import { loyaltyBalances, loyaltyEntries, loyaltyPrograms } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { adminDb, useTestDatabase } from './db';
import { useSaas } from './saasSupport';
import { settle } from './settle';
import { useTwoOrgs } from './support';

const TABLES = { programs: loyaltyPrograms, entries: loyaltyEntries, balances: loyaltyBalances };

/** The organisation's rows in each loyalty table, read as the owner. */
const rowsOf = async (orgId: string) =>
  Object.fromEntries(
    await Promise.all(
      Object.entries(TABLES).map(async ([name, table]) => {
        const [row] = await adminDb()
          .select({ rows: sql<number>`count(*)`.mapWith(Number) })
          .from(table)
          .where(eq(table.orgId, orgId));

        return [name, row?.rows ?? 0] as const;
      }),
    ),
  );

describe('deleting a workspace with loyalty points', { timeout: 300_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const saas = useSaas(t);

  it('deletes its programmes, entries and balances, and leaves the other workspace’s', async () => {
    const club = await t.owner().loyaltyPrograms.create({
      name: 'Club',
      pointValue: 1,
      plugins: ['hr'],
      expiryMonths: 12,
    });

    const [first, second] = await Promise.all(
      ['Bat', 'Dorj'].map(
        async (firstName) => (await t.owner().customers.create({ firstName })).id,
      ),
    );

    const of = (ownerId = '') => ({ programId: club.id, ownerType: 'customer' as const, ownerId });

    // Every kind of entry the ledger keeps: a reversal names its earn, a merge its owner.
    await t.hr().loyalty.earn({ ...of(first), points: 100, dedupeKey: 'e1' });
    await t.hr().loyalty.reverse({ reverses: 'e1', dedupeKey: 'r1', points: 10 });
    await t.hr().loyalty.spend({ ...of(first), points: 20, dedupeKey: 's1' });
    await t.owner().loyalty.adjust({ ...of(first), points: 5, reason: 'Gift' });
    await t.hr().loyalty.earn({ ...of(second), points: 7, dedupeKey: 'e2' });
    await t.owner().customers.merge({ ids: [first ?? '', second ?? ''], keepId: first ?? '' });

    const theirs = await t.other().loyaltyPrograms.create({ name: 'Theirs', pointValue: 1 });
    const dorj = (await t.other().customers.create({ firstName: 'Dorj' })).id;

    await t.other().loyalty.adjust({
      programId: theirs.id,
      ownerType: 'customer',
      ownerId: dorj,
      points: 3,
      reason: 'Gift',
    });

    expect(await rowsOf(t.ids.org)).toEqual({ programs: 1, entries: 6, balances: 1 });

    saas.enable();
    // Removed at once, not kept 30 days, so the purge runs now.
    expect(await saas.fromErxesIo('DELETE', `/organizations/${t.ids.org}?now=true`)).toMatchObject({
      status: 202,
      body: { organizationStatus: 'deleting' },
    });
    await settle();

    expect(await rowsOf(t.ids.org)).toEqual({ programs: 0, entries: 0, balances: 0 });
    expect(await rowsOf(t.ids.otherOrg)).toEqual({ programs: 1, entries: 1, balances: 1 });
  });
});
