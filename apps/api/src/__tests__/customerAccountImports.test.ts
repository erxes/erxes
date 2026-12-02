import { ImportedCustomerAccount } from '@erxes/core-contract';
import { hash } from 'bcryptjs';
import { describe, expect, it } from 'vite-plus/test';
import { sha256 } from '~/lib/crypto';
import { useCustomers } from './customerAuth.fixture';
import { useTestDatabase } from './db';

const OLD_PASSWORD = 'old-erxes-Pa55';
const CREATED_AT = '2025-03-04T05:06:07.000Z';
const SIGNED_IN_AT = '2026-11-25T10:00:00.000Z';

describe('importing old portal accounts', { timeout: 300_000 }, () => {
  useTestDatabase();

  const t = useCustomers();

  const customer = (firstName: string) => t.owner().customers.create({ firstName });

  const passwordsOn = (site: 'acme' | 'globex') =>
    (site === 'acme' ? t.owner() : t.other()).portals.update({
      id: t.sites[site],
      passwordSignIn: true,
    });

  it('keeps the account, its times and old password, so the customer signs in as before', async () => {
    await passwordsOn('acme');

    const anu = await customer('Anu');
    const passwordHash = await hash(sha256(OLD_PASSWORD), 10);

    const input = {
      customerId: anu.id,
      portalId: t.sites.acme,
      id: 'oLdPoRtAlUsEr0000001',
      createdAt: CREATED_AT,
      lastSignedInAt: SIGNED_IN_AT,
      passwordHash,
      logins: [
        { kind: 'email' as const, value: 'Anu@Example.com' },
        { kind: 'phone' as const, value: '+976 9911-2233' },
      ],
    };

    const account = await t.owner().customerAccounts.import(input);

    expect(account).toMatchObject({
      id: 'oLdPoRtAlUsEr0000001',
      customerId: anu.id,
      portalId: t.sites.acme,
      sessions: 0,
    });
    expect(account.logins.toSorted()).toEqual(['+97699112233', 'anu@example.com']);
    expect(new Date(account.createdAt).toISOString()).toBe(CREATED_AT);
    expect(new Date(account.lastSignedInAt ?? 0).toISOString()).toBe(SIGNED_IN_AT);

    // The customer now has the addresses too.
    const shown = await t.owner().customers.get({ id: anu.id });

    expect(shown.primaryEmail).toBe('anu@example.com');

    // Retried: the same account, nothing doubled.
    const again = await t.owner().customerAccounts.import(input);

    expect(again.id).toBe(account.id);
    expect(again.logins).toHaveLength(2);
    expect((await t.owner().customerAccounts.list({ customerId: anu.id })).data).toHaveLength(1);

    const { api } = t.app();

    const signedIn = await api.customerAuth.signInWithPassword({
      kind: 'email',
      value: 'anu@example.com',
      password: OLD_PASSWORD,
    });

    expect(signedIn.accessToken).toBeTruthy();
    await expect(
      t.app().api.customerAuth.signInWithPassword({
        kind: 'phone',
        value: '+97699112233',
        password: 'wrong-one',
      }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });

    const audit = await t.owner().audit.list({ action: 'customer_account.imported' });

    expect(audit.data).toHaveLength(1);
    expect(audit.data[0]).toMatchObject({
      targetId: account.id,
      targetType: 'customer_account',
    });
  });

  it('adds missing logins to an existing account, never replacing its password', async () => {
    const bold = await customer('Bold');

    const first = await t.owner().customerAccounts.import({
      customerId: bold.id,
      portalId: t.sites.acme,
      createdAt: CREATED_AT,
      passwordHash: await hash(sha256('first'), 10),
      logins: [{ kind: 'email', value: 'bold@example.com' }],
    });

    const second = await t.owner().customerAccounts.import({
      customerId: bold.id,
      portalId: t.sites.acme,
      createdAt: CREATED_AT,
      passwordHash: await hash(sha256('second'), 10),
      logins: [{ kind: 'phone', value: '88001122' }],
    });

    expect(second.id).toBe(first.id);
    expect(second.logins.toSorted()).toEqual(['88001122', 'bold@example.com']);

    const viaPhone = await t.app().api.customerAuth.signInWithPassword({
      kind: 'phone',
      value: '88001122',
      password: 'first',
    });

    expect(viaPhone.accessToken).toBeTruthy();
  });

  it("refuses a login or id another account holds, another org's portal and members", async () => {
    const [chuluun, dorj] = await Promise.all([customer('Chuluun'), customer('Dorj')]);

    await t.owner().customerAccounts.import({
      customerId: chuluun.id,
      portalId: t.sites.acme,
      id: 'oLdPoRtAlUsEr0000002',
      createdAt: CREATED_AT,
      logins: [{ kind: 'email', value: 'shared@example.com' }],
    });

    await expect(
      t.owner().customerAccounts.import({
        customerId: dorj.id,
        portalId: t.sites.acme,
        createdAt: CREATED_AT,
        logins: [{ kind: 'email', value: 'SHARED@example.com' }],
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'TAKEN',
      data: { field: 'logins' },
    });
    await expect(
      t.owner().customerAccounts.import({
        customerId: dorj.id,
        portalId: t.sites.acme,
        id: 'oLdPoRtAlUsEr0000002',
        createdAt: CREATED_AT,
        logins: [{ kind: 'email', value: 'dorj@example.com' }],
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'TAKEN',
      data: { field: 'id' },
    });

    // The refused import left nothing behind.
    expect((await t.owner().customerAccounts.list({ customerId: dorj.id })).data).toHaveLength(0);

    await expect(
      t.owner().customerAccounts.import({
        customerId: dorj.id,
        portalId: t.sites.globex,
        createdAt: CREATED_AT,
        logins: [{ kind: 'email', value: 'dorj@example.com' }],
      }),
    ).rejects.toMatchObject({ code: 'UNKNOWN_PORTAL' });
    await expect(
      t.member().customerAccounts.import({
        customerId: dorj.id,
        portalId: t.sites.acme,
        createdAt: CREATED_AT,
        logins: [{ kind: 'email', value: 'dorj@example.com' }],
      }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('takes only password hashes core reads', () => {
    const base = {
      customerId: 'c1',
      portalId: 'p1',
      createdAt: CREATED_AT,
      logins: [{ kind: 'email', value: 'a@example.com' }],
    };

    expect(ImportedCustomerAccount.safeParse({ ...base, passwordHash: 'plain-text' }).success).toBe(
      false,
    );
    expect(
      ImportedCustomerAccount.safeParse({
        ...base,
        passwordHash: `$2b$10$${'a'.repeat(53)}`,
      }).success,
    ).toBe(true);
  });
});
