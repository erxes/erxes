import { monthsLater } from '@erxes/core-contract';
import { events, loyaltyBalances, loyaltyEntries, newId } from '@erxes/core-db';
import { and, eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { runDaily } from '~/modules/loyalty/daily';
import { adminDb, useTestDatabase } from './db';
import { settle } from './settle';
import { useTwoOrgs } from './support';

const DAY = 24 * 60 * 60_000;

/** Rows of the organisation's table, by a filter of the loyalty columns. */
const countOf = async (
  table: typeof loyaltyEntries | typeof loyaltyBalances,
  where: ReturnType<typeof and>,
) =>
  (
    await adminDb()
      .select({ rows: sql<number>`count(*)`.mapWith(Number) })
      .from(table)
      .where(where)
  )[0]?.rows ?? 0;

/**
 * `owners` balances of the programme, each with an earn of `points` that expired a day ago,
 * written as the ledger keeps them (more than one batch of the job).
 */
const expiredEarns = async (org: string, programId: string, owners: number, points: number) => {
  const created = new Date(Date.now() - 40 * DAY);
  const ownerIds = Array.from({ length: owners }, () => newId());

  await adminDb()
    .insert(loyaltyEntries)
    .values(
      ownerIds.map((ownerId) => ({
        id: newId(),
        orgId: org,
        programId,
        ownerType: 'customer' as const,
        ownerId,
        kind: 'earn' as const,
        amount: points,
        expiresAt: new Date(Date.now() - DAY),
        source: 'hr',
        dedupeKey: `seed:${ownerId}`,
        createdAt: created,
      })),
    );
  await adminDb()
    .insert(loyaltyBalances)
    .values(
      ownerIds.map((ownerId) => ({
        orgId: org,
        programId,
        ownerType: 'customer' as const,
        ownerId,
        balance: points,
        earnedLifetime: points,
        lastActivityAt: created,
      })),
    );
};

describe('the daily loyalty job', { timeout: 300_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  /** A programme hr may use, in Acme or Globex. */
  const programme = (org: string, fields: { expiryMonths?: number } = {}) =>
    (org === t.ids.org ? t.owner() : t.other()).loyaltyPrograms.create({
      name: 'Club',
      pointValue: 1,
      plugins: ['hr'],
      ...fields,
    });

  it('expires what is due in every organisation, once, as core', async () => {
    const acme = await programme(t.ids.org, { expiryMonths: 1 });
    const globex = await programme(t.ids.otherOrg, { expiryMonths: 1 });
    const bat = (await t.owner().customers.create({ firstName: 'Bat' })).id;
    const dorj = (await t.other().customers.create({ firstName: 'Dorj' })).id;
    const ours = { programId: acme.id, ownerType: 'customer' as const, ownerId: bat };
    const theirs = { programId: globex.id, ownerType: 'customer' as const, ownerId: dorj };

    await t.hr().loyalty.earn({ ...ours, points: 50, dedupeKey: 'e1' });
    await t.hr(t.ids.otherOrg).loyalty.earn({ ...theirs, points: 70, dedupeKey: 'e1' });

    const due = new Date(monthsLater(new Date(), 1).getTime() + DAY);

    await runDaily(new Date());
    expect((await t.hr().loyalty.entries({ ...ours, kind: 'expire' })).data).toEqual([]);

    await runDaily(due);
    await runDaily(due);

    expect((await t.hr().loyalty.entries({ ...ours, kind: 'expire' })).data).toMatchObject([
      { amount: -50, source: 'core', dedupeKey: null, createdBy: null },
    ]);
    expect(
      (await t.hr(t.ids.otherOrg).loyalty.entries({ ...theirs, kind: 'expire' })).data,
    ).toMatchObject([{ amount: -70 }]);

    const [balance] = (await t.hr().loyalty.balance(ours)).data;

    // Expiry is no activity of the owner's.
    expect(balance).toMatchObject({ balance: 0, earnedLifetime: 50, nextExpiry: null });
    expect(new Date(balance?.lastActivityAt ?? 0).getTime()).toBeLessThan(due.getTime() - DAY);

    const [changed] = await adminDb()
      .select({ actorType: events.actorType, subjectId: events.subjectId, payload: events.payload })
      .from(events)
      .where(and(eq(events.orgId, t.ids.org), eq(events.type, 'core.loyalty.changed')))
      .orderBy(sql`${events.createdAt} desc`)
      .limit(1);

    expect(changed).toMatchObject({
      actorType: 'system',
      subjectId: bat,
      payload: { balance: 0, entry: { kind: 'expire', amount: -50 } },
    });
  });

  it('goes through more balances than one batch takes', async () => {
    const big = await programme(t.ids.org, { expiryMonths: 1 });

    await expiredEarns(t.ids.org, big.id, 1_205, 10);

    const ran = new Date();

    await runDaily(ran);

    // The next day's run finds nothing new for them, and leaves them as the first marked them.
    await runDaily(new Date(ran.getTime() + DAY));
    expect(
      await countOf(
        loyaltyBalances,
        and(eq(loyaltyBalances.programId, big.id), eq(loyaltyBalances.dailyCheckedAt, ran)),
      ),
    ).toBe(1_205);

    expect(
      await countOf(
        loyaltyEntries,
        and(eq(loyaltyEntries.programId, big.id), eq(loyaltyEntries.kind, 'expire')),
      ),
    ).toBe(1_205);
    expect(
      await countOf(
        loyaltyBalances,
        and(eq(loyaltyBalances.programId, big.id), eq(loyaltyBalances.balance, 0)),
      ),
    ).toBe(1_205);
  });

  it('rechecks many owners’ tiers in a job when a programme’s thresholds change', async () => {
    const ladder = [
      { key: 'silver', name: 'Silver', minPoints: 5 },
      { key: 'gold', name: 'Gold', minPoints: 50 },
    ];

    const tiered = await t.owner().loyaltyPrograms.create({
      name: 'Tiers',
      pointValue: 1,
      plugins: ['hr'],
      tiers: ladder,
    });

    await expiredEarns(t.ids.org, tiered.id, 520, 10);

    const silver = and(
      eq(loyaltyBalances.programId, tiered.id),
      eq(loyaltyBalances.tier, 'silver'),
    );

    // Past a batch, the update answers at once and a job moves the tiers.
    await t.owner().loyaltyPrograms.update({
      id: tiered.id,
      tiers: [
        { key: 'silver', name: 'Silver', minPoints: 1 },
        { key: 'gold', name: 'Gold', minPoints: 50 },
      ],
    });
    expect(await countOf(loyaltyBalances, silver)).toBe(0);
    await settle();
    expect(await countOf(loyaltyBalances, silver)).toBe(520);
  });
});
