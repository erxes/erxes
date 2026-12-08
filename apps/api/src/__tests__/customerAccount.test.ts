import { customerSessions } from '@erxes/core-db';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { aMinuteLater, lastCode, useCustomers } from './customerAuth.fixture';
import { adminDb, useTestDatabase } from './db';

/** Moves every refresh token's rotation two minutes back, past the grace for reuse. */
const rotatedTwoMinutesAgo = () =>
  adminDb()
    .update(customerSessions)
    .set({ rotatedAt: sql`${customerSessions.rotatedAt} - interval '2 minutes'` });

describe('customer accounts (decision 42)', { timeout: 300_000 }, () => {
  useTestDatabase();

  const t = useCustomers();

  it('keeps organisations apart: one address, two customers', async () => {
    const acme = await t.signedIn('both@example.com', 'acme');
    const globex = await t.signedIn('both@example.com', 'globex');

    expect(globex.customer.id).not.toBe(acme.customer.id);
    expect((await acme.me.customerAccount.me({})).id).toBe(acme.customer.id);
    expect((await globex.me.customerAccount.me({})).id).toBe(globex.customer.id);
  });

  it('rotates refresh tokens and ends the session when an old one comes back later', async () => {
    const first = await t.signedIn('rotate@example.com');
    const { api } = t.app();

    const second = await api.customerAuth.refresh({ refreshToken: first.refreshToken });

    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(
      (await t.app({ token: second.accessToken }).api.customerAccount.me({})).primaryEmail,
    ).toBe('rotate@example.com');

    // Right away, the first one again is a retry whose answer was lost: the same new token.
    expect(
      (await api.customerAuth.refresh({ refreshToken: first.refreshToken })).refreshToken,
    ).toBe(second.refreshToken);

    // Another portal's token can't use it.
    await expect(
      t.app({ site: 'outlet' }).api.customerAuth.refresh({ refreshToken: second.refreshToken }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_TOKEN' });

    // A made-up token for the session is refused, and the session goes on.
    const [sessionId] = second.refreshToken.split('.');

    await expect(
      api.customerAuth.refresh({ refreshToken: `${sessionId}.made-up` }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_TOKEN' });
    expect(
      (await t.app({ token: second.accessToken }).api.customerAccount.me({})).primaryEmail,
    ).toBe('rotate@example.com');

    // Two minutes on, the first one again: it leaked. The session ends, and its access tokens with it.
    await rotatedTwoMinutesAgo();
    await expect(
      api.customerAuth.refresh({ refreshToken: first.refreshToken }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_TOKEN' });
    await expect(
      api.customerAuth.refresh({ refreshToken: second.refreshToken }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_TOKEN' });
    await expect(
      t.app({ token: second.accessToken }).api.customerAccount.me({}),
    ).rejects.toMatchObject({ status: 401 });
  });

  it('gives refreshes at the same moment (two tabs) the same new tokens, and goes on', async () => {
    const first = await t.signedIn('tabs@example.com');
    const { api } = t.app();

    const refresh = (refreshToken: string) => api.customerAuth.refresh({ refreshToken });

    const tabs = await Promise.all([refresh(first.refreshToken), refresh(first.refreshToken)]);

    expect(new Set(tabs.map((tab) => tab.refreshToken)).size).toBe(1);

    const [tab] = tabs;

    if (!tab) throw new Error('no tab refreshed');

    expect((await refresh(tab.refreshToken)).refreshToken).not.toBe(tab.refreshToken);
  });

  it('signs the portal out with its refresh token', async () => {
    const session = await t.signedIn('leave@example.com');
    const { api } = t.app();

    expect(await api.customerAuth.signOut({ refreshToken: session.refreshToken })).toEqual({
      ok: true,
    });
    // Unknown tokens get the same answer.
    expect(await api.customerAuth.signOut({ refreshToken: 'nothing.here' })).toEqual({ ok: true });

    await expect(session.me.customerAccount.me({})).rejects.toMatchObject({ status: 401 });
    await expect(
      api.customerAuth.refresh({ refreshToken: session.refreshToken }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_TOKEN' });
  });

  it('lets customers manage their profile, logins and sessions', async () => {
    const { me } = await t.signedIn('owner-of-it@example.com');

    await aMinuteLater();

    const elsewhere = await t.signedIn('owner-of-it@example.com');

    expect(
      await me.customerAccount.update({ firstName: 'Bold', birthDate: '1990-04-01' }),
    ).toMatchObject({ firstName: 'Bold', birthDate: '1990-04-01' });

    // A phone, proved with a code by SMS.
    await me.customerAccount.addLogin({ kind: 'phone', value: '+976 8811 2233' });
    await expect(
      me.customerAccount.confirmLogin({ kind: 'phone', value: '+97688112233', code: '000000' }),
    ).rejects.toMatchObject({ code: 'INVALID_CODE' });

    const added = await me.customerAccount.confirmLogin({
      kind: 'phone',
      value: '+97688112233',
      code: await lastCode('+97688112233'),
    });

    expect(added).toMatchObject({ kind: 'phone', value: '+97688112233' });
    expect((await me.customerAccount.me({})).primaryPhone).toBe('+97688112233');

    // Someone else's login can't be added: the same answer, and no code goes to it.
    await t.signedIn('taken@example.com');
    await aMinuteLater();
    expect(
      await me.customerAccount.addLogin({ kind: 'email', value: 'taken@example.com' }),
    ).toEqual({ expiresInSeconds: 600, reply: null });
    await expect(
      me.customerAccount.confirmLogin({
        kind: 'email',
        value: 'taken@example.com',
        code: await lastCode('taken@example.com'),
      }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_CODE' });

    // Signs in with the phone too, then drops the email. The last one stays.
    const logins = (await me.customerAccount.logins({})).data;

    expect(logins.map((login) => login.kind)).toEqual(['email', 'phone']);

    const email = logins.find((login) => login.kind === 'email');

    await me.customerAccount.removeLogin({ id: email?.id ?? '' });
    await expect(me.customerAccount.removeLogin({ id: added.id })).rejects.toMatchObject({
      status: 409,
      code: 'LAST_LOGIN',
    });

    // Two sign-ins to the portal: this one and the one elsewhere.
    const sessions = (await me.customerAccount.sessions({})).data;

    expect(sessions.filter((session) => session.current)).toHaveLength(1);
    expect(sessions).toHaveLength(2);

    const other = sessions.find((session) => !session.current);

    await me.customerAccount.revokeSession({ id: other?.id ?? '' });
    await expect(elsewhere.me.customerAccount.me({})).rejects.toMatchObject({ status: 401 });

    await me.customerAccount.signOutEverywhere({});
    await expect(me.customerAccount.me({})).rejects.toMatchObject({ status: 401 });
  });

  it('joins the accounts of merged customers, one per portal, and keeps them signed in', async () => {
    const kept = await t.signedIn('kept-account@example.com');
    const other = await t.signedIn('other-account@example.com');
    const outlet = await t.signedIn('other-account@example.com', 'outlet');

    await t.owner().customers.merge({
      ids: [kept.customer.id, other.customer.id],
      keepId: kept.customer.id,
    });

    const accounts = await t.owner().customerAccounts.list({ customerId: kept.customer.id });

    const loginsOn = (portalId: string) =>
      accounts.data
        .find((account) => account.portalId === portalId)
        ?.logins.toSorted((a, b) => a.localeCompare(b));

    expect(accounts.data).toHaveLength(2);
    expect(loginsOn(t.sites.acme)).toEqual([
      'kept-account@example.com',
      'other-account@example.com',
    ]);
    expect(loginsOn(t.sites.outlet)).toEqual(['other-account@example.com']);

    // The other customer's sessions carry on as the kept customer once they refresh.
    const refreshed = await t
      .app({ site: 'outlet' })
      .api.customerAuth.refresh({ refreshToken: outlet.refreshToken });

    expect(
      (await t.app({ site: 'outlet', token: refreshed.accessToken }).api.customerAccount.me({})).id,
    ).toBe(kept.customer.id);

    await aMinuteLater();
    expect((await t.app().signIn('other-account@example.com')).customer.id).toBe(kept.customer.id);
  });

  it('lets staff delete an account the customer asks to be rid of; the customer stays', async () => {
    const acme = await t.signedIn('forget-me@example.com', 'acme');
    const outlet = await t.signedIn('forget-me@example.com', 'outlet');
    const customerId = acme.customer.id;
    const accounts = await t.owner().customerAccounts.list({ customerId });
    const onAcme = accounts.data.find((account) => account.portalId === t.sites.acme);

    if (!onAcme) throw new Error('no account on acme');

    // Members without contacts.delete may not, and another customer's id finds nothing.
    await expect(
      t.member().customerAccounts.remove({ customerId, id: onAcme.id }),
    ).rejects.toMatchObject({ status: 403 });

    const someoneElse = await t.owner().customers.create({ firstName: 'Else' });

    await expect(
      t.owner().customerAccounts.remove({ customerId: someoneElse.id, id: onAcme.id }),
    ).rejects.toMatchObject({ status: 404 });

    expect(await t.owner().customerAccounts.remove({ customerId, id: onAcme.id })).toEqual({
      ok: true,
    });

    // Signed out at once, refresh tokens too; the other portal's account carries on.
    await expect(acme.me.customerAccount.me({})).rejects.toMatchObject({ status: 401 });
    await expect(
      t.app().api.customerAuth.refresh({ refreshToken: acme.refreshToken }),
    ).rejects.toMatchObject({ status: 401 });
    expect((await outlet.me.customerAccount.me({})).id).toBe(customerId);

    const left = await t.owner().customerAccounts.list({ customerId });

    expect(left.data.map((account) => account.portalId)).toEqual([t.sites.outlet]);
    expect((await t.owner().customers.get({ id: customerId })).primaryEmail).toBe(
      'forget-me@example.com',
    );

    // Audited by portal, without the logins.
    const [entry] = (await t.owner().audit.list({ targetId: onAcme.id })).data;

    expect(entry).toMatchObject({
      action: 'customer_account.deleted',
      targetLabel: 'acme shop',
      metadata: { portalId: t.sites.acme, customerId },
    });
    expect(JSON.stringify(entry)).not.toContain('forget-me@example.com');

    // Signing in again finds no account; they may sign up afresh.
    await aMinuteLater();
    await expect(t.app().signIn('forget-me@example.com')).rejects.toBeTruthy();
  });

  it('lets a customer delete their own account on the portal they signed in to', async () => {
    const acme = await t.signedIn('leave-me@example.com', 'acme');
    const outlet = await t.signedIn('leave-me@example.com', 'outlet');
    const customerId = acme.customer.id;
    const before = await t.owner().customerAccounts.list({ customerId });
    const onAcme = before.data.find((account) => account.portalId === t.sites.acme);

    if (!onAcme) throw new Error('no account on acme');

    expect(await acme.me.customerAccount.remove({})).toEqual({ ok: true });

    // Signed out at once, refresh tokens too; the other portal's account carries on.
    await expect(acme.me.customerAccount.me({})).rejects.toMatchObject({ status: 401 });
    await expect(
      t.app().api.customerAuth.refresh({ refreshToken: acme.refreshToken }),
    ).rejects.toMatchObject({ status: 401 });
    expect((await outlet.me.customerAccount.me({})).id).toBe(customerId);

    const left = await t.owner().customerAccounts.list({ customerId });

    expect(left.data.map((account) => account.portalId)).toEqual([t.sites.outlet]);
    expect((await t.owner().customers.get({ id: customerId })).primaryEmail).toBe(
      'leave-me@example.com',
    );

    // Audited as the customer's own act, by portal, without the logins.
    const [entry] = (await t.owner().audit.list({ targetId: onAcme.id })).data;

    expect(entry).toMatchObject({
      action: 'customer_account.deleted',
      actorType: 'customer',
      actorId: customerId,
      targetLabel: 'acme shop',
      metadata: { portalId: t.sites.acme, customerId },
    });
    expect(JSON.stringify(entry)).not.toContain('leave-me@example.com');

    // Signing in again finds no account; they may sign up afresh.
    await aMinuteLater();
    await expect(t.app().signIn('leave-me@example.com')).rejects.toBeTruthy();
  });
});
