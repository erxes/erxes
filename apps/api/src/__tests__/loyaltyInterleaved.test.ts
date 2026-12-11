import { monthsLater } from '@erxes/core-contract';
import { loyaltyEntries } from '@erxes/core-db';
import { and, eq, sql } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { runDaily } from '~/modules/loyalty/daily';
import { adminDb, useTestDatabase } from './db';
import { useTwoOrgs } from './support';

const DAY = 24 * 60 * 60_000;

const pause = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Writes a test-only trigger holds for 3 s, with their locks. */
const SLOW = {
  /** The daily job's `expire` entries. */
  expire: { table: 'core_loyalty_entries', on: 'insert', when: `new.kind = 'expire'` },
  /** A balance's tier changing alone, as a programme's new tiers recheck it. */
  recheck: {
    table: 'core_loyalty_balances',
    on: 'update',
    when: 'new.balance = old.balance and new.tier is distinct from old.tier',
  },
  /** Any change to a programme. */
  program: { table: 'core_loyalty_programs', on: 'update', when: 'true' },
} as const;

/** What `SLOW[kind]` names waits 3 s before it is written, its locks held. */
const slowDown = async (kind: keyof typeof SLOW) => {
  const { table, on, when } = SLOW[kind];

  await adminDb().execute(
    sql.raw(`create or replace function slow_${kind}() returns trigger language plpgsql as $$
      begin
        if ${when} then perform pg_sleep(3); end if;
        return new;
      end $$`),
  );
  await adminDb().execute(
    sql.raw(`create trigger slow_${kind} before ${on} on ${table}
      for each row execute function slow_${kind}()`),
  );
};

const tiers = (goldFrom: number | null) => [
  { key: 'silver', name: 'Silver', minPoints: goldFrom === null ? null : 0 },
  { key: 'gold', name: 'Gold', minPoints: goldFrom },
];

/** What of the ledger still names the customer. */
const entriesOf = (ownerId: string) =>
  adminDb()
    .select({ kind: loyaltyEntries.kind, amount: loyaltyEntries.amount })
    .from(loyaltyEntries)
    .where(and(eq(loyaltyEntries.ownerType, 'customer'), eq(loyaltyEntries.ownerId, ownerId)));

/**
 * Loyalty work that comes in between other work: the daily job and a merge, a programme change
 * and a write. A test-only trigger holds one side for 3 s with its locks, so the other lands in
 * the window.
 */
describe('loyalty work interleaved', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  afterEach(async () => {
    vi.useRealTimers();

    for (const [kind, { table }] of Object.entries(SLOW)) {
      await adminDb().execute(sql.raw(`drop trigger if exists slow_${kind} on ${table}`));
    }
  });

  /** A programme hr may use with these fields, a customer, and the owner to spread into calls. */
  const club = async (fields: { tiers?: ReturnType<typeof tiers>; expiryMonths?: number }) => {
    const program = await t.owner().loyaltyPrograms.create({
      name: 'Club',
      pointValue: 1,
      plugins: ['hr'],
      ...fields,
    });

    const customer = await t.owner().customers.create({ firstName: 'Bat' });

    return {
      program,
      owner: { programId: program.id, ownerType: 'customer' as const, ownerId: customer.id },
    };
  };

  it('an earn while a member lowers a tier’s threshold ends on the tier the new thresholds give', async () => {
    const { program, owner } = await club({ tiers: tiers(1_000) });

    await t.hr().loyalty.earn({ ...owner, points: 900, dedupeKey: 'order:1:earn' });
    await slowDown('recheck');

    // Gold now starts at 500, its recheck held before it commits; a sale earns 50 meanwhile.
    const update = t.owner().loyaltyPrograms.update({ id: program.id, tiers: tiers(500) });

    await pause(800);
    await t.hr().loyalty.earn({ ...owner, points: 50, dedupeKey: 'order:2:earn' });
    await update;

    expect((await t.hr().loyalty.balance(owner)).data).toMatchObject([
      { earnedLifetime: 950, tier: 'gold' },
    ]);
  });

  it('two changes at once to a programme each keep its rules, the second checked on the first', async () => {
    const { program } = await club({ tiers: tiers(1_000) });

    await slowDown('program');

    // One member makes the tiers manual; another adds a window, which needs thresholds.
    const manual = t.owner().loyaltyPrograms.update({ id: program.id, tiers: tiers(null) });

    await pause(800);
    await expect(
      t.owner().loyaltyPrograms.update({ id: program.id, tierWindowMonths: 12 }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_INPUT' });
    await manual;

    const [stored] = (await t.owner().loyaltyPrograms.list({})).data.filter(
      (row) => row.id === program.id,
    );

    expect(stored).toMatchObject({ tierWindowMonths: null, tiers: tiers(null) });
  });

  it('an earn while a member archives the programme is refused once the archive is in', async () => {
    const { program, owner } = await club({});

    await slowDown('program');

    const archived = t.owner().loyaltyPrograms.archive({ id: program.id });

    await pause(800);
    await expect(
      t.hr().loyalty.earn({ ...owner, points: 50, dedupeKey: 'archived:1:earn' }),
    ).rejects.toMatchObject({ status: 409, code: 'PROGRAM_ARCHIVED' });
    await archived;
  });

  it('a merge while the daily job expires the merged customer’s points takes the expiry along', async () => {
    const program = await t.owner().loyaltyPrograms.create({
      name: 'Club',
      pointValue: 1,
      plugins: ['hr'],
      expiryMonths: 1,
    });

    const of = (ownerId: string) => ({
      programId: program.id,
      ownerType: 'customer' as const,
      ownerId,
    });

    // The kept customer has a gift that never expires; the merged one 100 points that will.
    const kept = (await t.owner().customers.create({ firstName: 'Bat' })).id;
    const merged = (await t.owner().customers.create({ firstName: 'Bat 2' })).id;

    await t.owner().loyalty.adjust({ ...of(kept), points: 100, reason: 'Welcome gift' });
    await t.hr().loyalty.earn({ ...of(merged), points: 100, dedupeKey: `earn:${merged}` });

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(monthsLater(new Date(), 2));
    await slowDown('expire');

    // The daily job expires the merged customer's 100; a member merges the two meanwhile.
    const daily = runDaily(new Date());

    await pause(800);
    await t.owner().customers.merge({ ids: [kept, merged], keepId: kept });
    await daily;

    // Nothing of the ledger stays with the customer who is gone.
    expect(await entriesOf(merged)).toEqual([]);

    // The 100 expired once; the gift stays, and another day's run takes nothing.
    vi.setSystemTime(Date.now() + DAY);
    await runDaily(new Date());
    expect((await t.owner().loyalty.balance(of(kept))).data).toMatchObject([{ balance: 100 }]);
  });
});
