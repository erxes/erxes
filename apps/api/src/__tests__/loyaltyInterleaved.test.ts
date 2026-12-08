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

/** The daily job's `expire` entries wait 3 s before they are written. */
const slowExpiries = async () => {
  await adminDb().execute(sql`
    create or replace function slow_expire() returns trigger language plpgsql as $$
    begin
      if new.kind = 'expire' then perform pg_sleep(3); end if;
      return new;
    end $$`);
  await adminDb().execute(sql`
    create trigger slow_expire before insert on core_loyalty_entries
    for each row execute function slow_expire()`);
};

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
    await adminDb().execute(sql`drop trigger if exists slow_expire on core_loyalty_entries`);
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
    await slowExpiries();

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
