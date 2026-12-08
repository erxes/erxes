import { balanceIn, club, expectMatch, type LoyaltyScenario } from '../scenarioKit';
import type { LoyaltyClients } from '../loyaltyDouble';

// Expiry without lots: the daily job takes what earns due now add up to, less every debit.

/** The owner's expire entries, newest first. */
const expiries = async (
  client: LoyaltyClients,
  owner: { programId: string; ownerType: 'customer' | 'company'; ownerId: string },
) => (await client.loyalty.entries({ ...owner, kind: 'expire' })).data.map((entry) => entry.amount);

export const expiryScenarios: LoyaltyScenario[] = [
  {
    name: 'points not spent expire expiryMonths after they were earned; a second run takes nothing',
    run: async (driver) => {
      const { owner, sales } = await club(driver, { expiryMonths: 12 });

      await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'e1' });
      await sales.loyalty.spend({ ...owner, points: 30, dedupeKey: 's1' });
      await driver.advance({ months: 11 });
      await driver.daily();
      expectMatch(await expiries(sales, owner), [], 'not due yet');
      await driver.advance({ months: 1, days: 1 });
      await driver.daily();
      expectMatch(await expiries(sales, owner), [-70], 'due');
      expectMatch(await balanceIn(sales, owner), { balance: 0, nextExpiry: null });
      await driver.daily();
      expectMatch(await expiries(sales, owner), [-70], 'second run');

      const [last] = (await driver.changed()).slice(-1);

      expectMatch(last, { balance: 0, entry: { kind: 'expire', amount: -70, source: 'core' } });
    },
  },
  {
    name: 'the soonest-expiring points are spent first, and nextExpiry says what goes next',
    run: async (driver) => {
      const { owner, sales } = await club(driver, { expiryMonths: 6 });
      const first = await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'e1' });

      await driver.advance({ months: 3 });

      const second = await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'e2' });

      expectMatch(
        second.balance.nextExpiry,
        { points: 100, at: first.entry.expiresAt },
        'first earn',
      );

      const spent = await sales.loyalty.spend({ ...owner, points: 120, dedupeKey: 's1' });

      expectMatch(
        spent.balance.nextExpiry,
        { points: 80, at: second.entry.expiresAt },
        'second earn',
      );
      await driver.advance({ months: 3, days: 1 });
      await driver.daily();
      expectMatch(await expiries(sales, owner), [], 'the first was spent');
      await driver.advance({ months: 3 });
      await driver.daily();
      expectMatch(await expiries(sales, owner), [-80], 'what the second has left');
    },
  },
  {
    name: 'a reversal undoes the entry it names: reversed earns never expire, reversed spends can',
    run: async (driver) => {
      const { owner, sales } = await club(driver, { expiryMonths: 1 });

      await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'e1' });
      await sales.loyalty.reverse({ reverses: 'e1', dedupeKey: 'r1', points: 40 });
      await sales.loyalty.spend({ ...owner, points: 60, dedupeKey: 's1' });
      await sales.loyalty.reverse({ reverses: 's1', dedupeKey: 'r2', points: 25 });
      expectMatch((await balanceIn(sales, owner)).nextExpiry?.points, 25, 'next');
      await driver.advance({ months: 1, days: 1 });
      await driver.daily();
      expectMatch(await expiries(sales, owner), [-25]);
      expectMatch((await balanceIn(sales, owner)).balance, 0, 'balance');
    },
  },
  {
    name: 'gifts never expire; taking points by hand counts as spending the soonest',
    run: async (driver) => {
      const { owner, sales, member } = await club(driver, { expiryMonths: 1 });

      await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'e1' });
      await member.loyalty.adjust({ ...owner, points: 50, reason: 'Gift' });
      await member.loyalty.adjust({ ...owner, points: -30, reason: 'Correction' });
      await driver.advance({ months: 1, days: 1 });
      await driver.daily();
      expectMatch(await expiries(sales, owner), [-70]);
      expectMatch(await balanceIn(sales, owner), { balance: 50, nextExpiry: null });
    },
  },
  {
    name: 'a new expiryMonths applies to later earns; points of a programme without one never expire',
    run: async (driver) => {
      const { owner, sales, member, program } = await club(driver, { expiryMonths: 12 });

      await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'e1' });
      await member.loyaltyPrograms.update({ id: program.id, expiryMonths: 1 });
      await sales.loyalty.earn({ ...owner, points: 50, dedupeKey: 'e2' });
      await member.loyaltyPrograms.update({ id: program.id, expiryMonths: null });

      const forever = await sales.loyalty.earn({ ...owner, points: 25, dedupeKey: 'e3' });

      expectMatch(forever.entry.expiresAt, null, 'no expiry');
      await driver.advance({ months: 1, days: 1 });
      await driver.daily();
      expectMatch(await expiries(sales, owner), [-50], 'the shortened earn');
      await driver.advance({ months: 120 });
      await driver.daily();
      expectMatch(await expiries(sales, owner), [-100, -50], 'the first earn');
      expectMatch((await balanceIn(sales, owner)).balance, 25, 'what never expires');
    },
  },
];
