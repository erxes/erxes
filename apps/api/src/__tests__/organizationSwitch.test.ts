import { auditLogs, newId, rateLimits, usedTokens, users } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { config } from '~/config';
import { hashPassword } from '~/lib/crypto';
import { inOrder } from '~/lib/sequence';
import { signJwt } from '~/lib/signing';
import { codeAt, currentStep } from '~/modules/auth/totp';
import { createOrganization } from '~/modules/organizations/organizations.service';
import { adminDb, currentToken, useTestDatabase } from './db';
import { useTestServer } from './support';

const PASSWORD = 'Owner-pass-1';

/** The sign-in token in a switch link; null for an organisation's plain address. */
const tokenOf = (url: string) => new URL(url).searchParams.get('token');

describe('organisation switcher', { timeout: 240_000 }, () => {
  useTestDatabase();

  const server = useTestServer();
  const orgs = { acme: '', globex: '', initech: '' };
  let passwordHash = '';

  /** An account in `orgId`; the same email in another organisation is another account. */
  const addUser = async (
    orgId: string,
    email: string,
    fields: Partial<typeof users.$inferInsert> = {},
  ) => {
    const id = newId();

    await adminDb()
      .insert(users)
      .values({ id, orgId, email, role: 'member', status: 'active', passwordHash, ...fields });

    return id;
  };

  beforeAll(async () => {
    passwordHash = await hashPassword(PASSWORD);

    const create = async (subdomain: string, name: string) =>
      (
        await createOrganization({
          subdomain,
          name,
          owner: { email: 'boss@group.mn', passwordHash },
        })
      ).organization.id;

    orgs.initech = await create('initech', 'Initech');
    orgs.globex = await create('globex', 'Globex');
    orgs.acme = await create('acme', 'Acme');
  });

  beforeEach(() => {
    config.auth.organizationSwitcher = true;
  });

  afterEach(() => {
    config.auth.organizationSwitcher = false;
    vi.useRealTimers();
  });

  const signIn = async (email: string, subdomain = 'acme') => {
    const browser = server.browser();

    await browser.api.auth.signIn({ email, password: PASSWORD, subdomain });

    return browser;
  };

  /** Follows a switch link the way a browser does: where it leads and the session it sets. */
  const open = async (url: string, cookie = '') => {
    const { pathname, search } = new URL(url);

    const response = await fetch(server.url(`${pathname}${search}`), {
      redirect: 'manual',
      headers: cookie ? { cookie } : {},
    });

    const session = response.headers
      .getSetCookie()
      .find((item) => item.startsWith('erxes_session='))
      ?.split(';')[0];

    return { status: response.status, location: response.headers.get('location'), session };
  };

  it('is off unless the server turns it on', async () => {
    const boss = await signIn('boss@group.mn');
    const { url } = await boss.api.auth.switchOrganization({ organizationId: orgs.globex });

    config.auth.organizationSwitcher = false;

    expect(await boss.api.auth.organizations({})).toEqual({ data: [] });
    await expect(
      boss.api.auth.switchOrganization({ organizationId: orgs.globex }),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
    // A link from before it was turned off is no way in either.
    expect(await open(url)).toMatchObject({ location: '/', session: undefined });
  });

  it('lists the organisations where the email is an active member who signs in', async () => {
    await addUser(orgs.acme, 'worker@group.mn');
    await addUser(orgs.globex, 'Worker@Group.mn');
    await addUser(orgs.initech, 'worker@group.mn', { status: 'disabled' });

    const worker = await signIn('worker@group.mn');
    const boss = await signIn('boss@group.mn');

    expect(await worker.api.auth.organizations({})).toEqual({
      data: [
        { id: orgs.acme, name: 'Acme' },
        { id: orgs.globex, name: 'Globex' },
      ],
    });
    expect((await boss.api.auth.organizations({})).data).toHaveLength(3);
    await expect(
      worker.api.auth.switchOrganization({ organizationId: orgs.initech }),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });

  it('signs the member in to the other organisation, once per link', async () => {
    const boss = await signIn('boss@group.mn');
    const { url } = await boss.api.auth.switchOrganization({ organizationId: orgs.globex });
    const opened = await open(url, boss.cookie());

    expect(opened).toMatchObject({ status: 302, location: '/' });

    const session = await server.browser(opened.session).api.auth.me({});

    expect(session.organization.id).toBe(orgs.globex);
    expect(session.user.email).toBe('boss@group.mn');
    // The organisation they came from keeps its own session.
    expect((await boss.api.auth.me({})).organization.id).toBe(orgs.acme);

    const [entry] = await adminDb()
      .select({ metadata: auditLogs.metadata, actorId: auditLogs.actorId })
      .from(auditLogs)
      .where(and(eq(auditLogs.orgId, orgs.globex), eq(auditLogs.action, 'auth.signed_in')));

    expect(entry).toEqual({
      metadata: { method: 'switch', from: 'Acme' },
      actorId: session.user.id,
    });

    expect(await open(url)).toMatchObject({ location: '/', session: undefined });
  });

  it('leads to the other organisation’s own address', async () => {
    const { url } = config.app;

    config.app.url = 'https://{subdomain}.group.mn';

    try {
      const boss = await signIn('boss@group.mn');
      const answer = await boss.api.auth.switchOrganization({ organizationId: orgs.globex });

      expect(new URL(answer.url).origin).toBe('https://globex.group.mn');
    } finally {
      config.app.url = url;
    }
  });

  it('gives no link to an app or a key acting as the member', async () => {
    const user = await addUser(orgs.acme, 'robot@group.mn');

    await addUser(orgs.globex, 'robot@group.mn');

    const app = server.client({ user, org: orgs.acme });

    await expect(
      app.auth.switchOrganization({ organizationId: orgs.globex }),
    ).rejects.toMatchObject({ status: 403, code: 'NOT_ALLOWED' });

    // Nor with a session cookie of its own beside the member's token.
    const beside = await fetch(server.url('/core/v1/auth/switch'), {
      method: 'POST',
      headers: {
        ...server.headers(await currentToken(user, orgs.acme)),
        cookie: (await signIn('boss@group.mn')).cookie(),
        'content-type': 'application/json',
      },
      body: JSON.stringify({ organizationId: orgs.globex }),
    });

    expect(beside.status).toBe(403);
  });

  it('counts the links an address opens', async () => {
    const link = server.url('/core/v1/auth/switch?token=guess');
    const statuses = new Set<number>();

    await inOrder(Array.from({ length: 61 }), async () => {
      statuses.add((await fetch(link, { redirect: 'manual' })).status);
    });

    expect([...statuses]).toEqual([302, 429]);
    await adminDb().delete(rateLimits);
  });

  it('refuses a link that is late, forged, or older than a sign-out everywhere', async () => {
    const id = await addUser(orgs.acme, 'late@group.mn');
    const target = await addUser(orgs.globex, 'late@group.mn');
    const late = await signIn('late@group.mn');
    const link = () => late.api.auth.switchOrganization({ organizationId: orgs.globex });
    const refused = { status: 302, location: '/', session: undefined };

    const first = await link();

    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 90_000 });
    expect(await open(first.url)).toMatchObject(refused);
    vi.useRealTimers();

    const claims = { org: orgs.globex, sv: 1, role: 'member', from: 'Acme' };
    const options = { audience: 'erxes-core', subject: target, expiresInSeconds: 60, jti: newId() };
    const forged = await signJwt(claims, { ...options, typ: 'erxes-support+jwt' });

    expect(await open(first.url.replace(tokenOf(first.url) ?? '', forged))).toMatchObject(refused);

    const second = await link();

    await adminDb().update(users).set({ sessionVersion: 2 }).where(eq(users.id, target));
    expect(await open(second.url)).toMatchObject(refused);

    const third = await link();

    await adminDb().update(users).set({ role: 'owner' }).where(eq(users.id, target));
    expect(await open(third.url)).toMatchObject(refused);
    await adminDb().update(users).set({ role: 'member' }).where(eq(users.id, target));

    const fourth = await link();

    await adminDb().update(users).set({ status: 'disabled' }).where(eq(users.id, target));
    expect(await open(fourth.url)).toMatchObject(refused);
    expect((await late.api.auth.me({})).user.id).toBe(id);
  });

  it('asks for a sign-in where the account has a higher role', async () => {
    await addUser(orgs.acme, 'climber@group.mn', { role: 'admin' });
    await addUser(orgs.globex, 'climber@group.mn', { role: 'owner' });

    const climber = await signIn('climber@group.mn');
    const up = await climber.api.auth.switchOrganization({ organizationId: orgs.globex });

    expect(tokenOf(up.url)).toBeNull();
    expect(new URL(up.url).pathname).toBe('/');

    const owner = await signIn('climber@group.mn', 'globex');
    const down = await owner.api.auth.switchOrganization({ organizationId: orgs.acme });

    expect(tokenOf(down.url)).not.toBeNull();
  });

  it('asks a two-factor member for their code, unless they are signed in there', async () => {
    await addUser(orgs.acme, 'careful@group.mn');

    const target = await addUser(orgs.globex, 'careful@group.mn');

    const there = await signIn('careful@group.mn', 'globex');
    const { secret } = await there.api.auth.twoFactorSetup({});

    const { recoveryCodes } = await there.api.auth.twoFactorEnable({
      code: codeAt(secret, currentStep()),
    });

    const here = await signIn('careful@group.mn');

    const link = async () =>
      (await here.api.auth.switchOrganization({ organizationId: orgs.globex })).url;

    const opened = await open(await link(), here.cookie());

    // The session on that address, if any, is ended rather than started.
    expect(opened.session).toBe('erxes_session=');
    expect(opened.location).toMatch(/^\/#two-factor=/);

    const challenge = new URLSearchParams(opened.location?.split('#')[1]).get('two-factor') ?? '';

    const answer = () =>
      server
        .browser()
        .api.auth.signInTwoFactor({ challenge, recoveryCode: recoveryCodes[0] ?? '' });

    // A role raised before the code is typed ends the switch; the code isn't spent.
    await adminDb().update(users).set({ role: 'admin' }).where(eq(users.id, target));
    await expect(answer()).rejects.toMatchObject({ code: 'CHALLENGE_EXPIRED' });
    await adminDb().update(users).set({ role: 'member' }).where(eq(users.id, target));

    const session = await answer();

    expect(session.organization.id).toBe(orgs.globex);

    const entries = await adminDb()
      .select({ metadata: auditLogs.metadata })
      .from(auditLogs)
      .where(and(eq(auditLogs.targetId, session.user.id), eq(auditLogs.action, 'auth.signed_in')));

    expect(entries.map(({ metadata }) => metadata)).toContainEqual({
      twoFactor: 'recovery code',
      method: 'switch',
      from: 'Acme',
    });
    expect(await open(await link(), there.cookie())).toMatchObject({
      location: '/',
      session: undefined,
    });
  });

  it('keeps members from giving themselves another member’s email', async () => {
    const id = await addUser(orgs.acme, 'curious@group.mn');
    const curious = await signIn('curious@group.mn');
    const rename = () => curious.api.users.update({ id, email: 'curious2@group.mn' });

    await expect(rename()).rejects.toMatchObject({ status: 403 });
    // The rest of their profile stays theirs.
    await curious.api.users.update({ id, email: 'curious@group.mn', fullName: 'Curious' });

    const boss = await signIn('boss@group.mn');

    await boss.api.users.update({ id, email: 'renamed@group.mn' });

    config.auth.organizationSwitcher = false;
    expect(await rename()).toMatchObject({ email: 'curious2@group.mn' });
  });

  it('forgets spent links once they have expired', async () => {
    await adminDb()
      .insert(usedTokens)
      .values({ jti: 'switch:old', expiresAt: new Date(Date.now() - 2 * 60 * 60 * 1000) });

    const boss = await signIn('boss@group.mn');

    await open((await boss.api.auth.switchOrganization({ organizationId: orgs.globex })).url);

    const left = await adminDb().select({ jti: usedTokens.jti }).from(usedTokens);

    expect(left.map(({ jti }) => jti)).not.toContain('switch:old');
  });
});
