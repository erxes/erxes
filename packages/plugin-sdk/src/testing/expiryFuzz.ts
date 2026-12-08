import type { LoyaltyClients } from './loyaltyDouble';
import {
  addLot,
  expireLots,
  type Lots,
  lotsBalance,
  newLots,
  returnSpend,
  reverseEarn,
  spendLots,
} from './lots';
import { balanceIn, expectMatch, inOrder, type LoyaltyDriver } from './scenarioKit';

// Random earns, spends, reversals, adjustments, clock moves and daily runs against a driver
// and the lots model side by side: lite never expires more than lots by any daily run, and the
// two balances differ by exactly what lots expired more. Lite expires less where debits came
// before the earns they are counted against, where a spend given back went to later lots, and
// after a programme's expiry was shortened.

/** mulberry32: the same seed gives the same run, so a failure can be run again. */
const randomOf = (seed: number) => {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;

    let mixed = Math.imul(state ^ (state >>> 15), state | 1);

    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
};

/** An earn or spend that can still be reversed. */
interface Reversible {
  key: string;
  entryId: string;
  left: number;
}

/** What the fuzz saw: daily runs compared, the points lite expired, and how often it had less. */
export interface FuzzSeen {
  dailies: number;
  expired: number;
  /** Daily runs after which lite had expired fewer points than lots so far. */
  later: number;
}

interface Run {
  name: string;
  random: () => number;
  sales: LoyaltyClients;
  member: LoyaltyClients;
  owner: { programId: string; ownerType: 'customer'; ownerId: string };
  lots: Lots;
  balance: number;
  /** What lite expired for this owner so far. */
  expired: number;
  keys: number;
  earns: Reversible[];
  spends: Reversible[];
  shortened: boolean;
  seen: FuzzSeen;
}

const between = (run: Run, low: number, high: number) =>
  low + Math.floor(run.random() * (high - low + 1));

const nextKey = (run: Run, kind: string) => {
  run.keys += 1;

  return `${run.name}:${kind}:${run.keys}`;
};

/** What may be spent in both: lite's balance, and what the lots hold. */
const spendable = (run: Run) => Math.min(run.balance, lotsBalance(run.lots));

const earn = async (run: Run) => {
  const points = between(run, 1, 100);
  const dedupeKey = nextKey(run, 'earn');
  const written = await run.sales.loyalty.earn({ ...run.owner, points, dedupeKey });
  const expiresAt = written.entry.expiresAt ? Date.parse(written.entry.expiresAt) : null;

  addLot(run.lots, { entryId: written.entry.id, points, expiresAt });
  run.earns.push({ key: dedupeKey, entryId: written.entry.id, left: points });
  run.balance = written.balance.balance;
};

const spend = async (run: Run) => {
  const most = spendable(run);

  if (most <= 0) return;

  const points = between(run, 1, most);
  const dedupeKey = nextKey(run, 'spend');
  const written = await run.sales.loyalty.spend({ ...run.owner, points, dedupeKey });

  spendLots(run.lots, points, written.entry.id);
  run.spends.push({ key: dedupeKey, entryId: written.entry.id, left: points });
  run.balance = written.balance.balance;
};

/** Reverses part of a random earn or spend that has some left, or all that is left. */
const reverse = async (
  run: Run,
  among: Reversible[],
  undo: (entryId: string, points: number) => void,
) => {
  const open = among.filter((item) => item.left > 0);
  const item = open[between(run, 0, open.length - 1)];

  if (!item) return;

  const points = run.random() < 0.2 ? undefined : between(run, 1, item.left);

  const written = await run.sales.loyalty.reverse({
    reverses: item.key,
    dedupeKey: nextKey(run, 'reverse'),
    points,
  });

  const reversed = Math.abs(written.entry.amount);

  undo(item.entryId, reversed);
  item.left -= reversed;
  run.balance = written.balance.balance;
};

const adjust = async (run: Run) => {
  const gift = run.random() < 0.5;
  const most = gift ? 50 : spendable(run);

  if (most <= 0) return;

  const points = between(run, 1, most);

  const written = await run.member.loyalty.adjust({
    ...run.owner,
    points: gift ? points : -points,
    reason: gift ? 'Gift' : 'Correction',
  });

  if (gift) addLot(run.lots, { entryId: null, points, expiresAt: null });
  else spendLots(run.lots, points);

  run.balance = written.balance.balance;
};

/** Runs the daily job in both and compares what each expired so far. */
const daily = async (driver: LoyaltyDriver, run: Run, step: string) => {
  await driver.daily();
  expireLots(run.lots, (await driver.now()).getTime());

  const page = await run.sales.loyalty.entries({ ...run.owner, kind: 'expire', limit: 100 });
  const expired = page.data.reduce((sum, entry) => sum - entry.amount, 0);

  run.balance = (await balanceIn(run.sales, run.owner)).balance;

  if (expired > run.lots.expired) {
    throw new Error(
      `${run.name} ${step}: lite expired ${expired}, more than lots' ${run.lots.expired}`,
    );
  }

  expectMatch(
    run.balance - lotsBalance(run.lots),
    run.lots.expired - expired,
    `${run.name} ${step}: lite's balance above lots'`,
  );
  run.seen.dailies += 1;
  run.seen.expired += expired - run.expired;
  run.seen.later += expired < run.lots.expired ? 1 : 0;
  run.expired = expired;
};

const STEPS = [
  { weight: 30, run: earn },
  { weight: 20, run: spend },
  {
    weight: 10,
    run: (run: Run) =>
      reverse(run, run.earns, (entryId, points) => reverseEarn(run.lots, entryId, points)),
  },
  {
    weight: 10,
    run: (run: Run) =>
      reverse(run, run.spends, (entryId, points) => returnSpend(run.lots, entryId, points)),
  },
  { weight: 10, run: adjust },
] as const;

/** One random step: a write, a clock move, or a daily run. */
const step = async (driver: LoyaltyDriver, run: Run, index: number) => {
  const roll = run.random() * 100;

  if (roll >= 80) return driver.advance({ days: between(run, 1, 45) });

  if (roll >= 72) return daily(driver, run, `step ${index}`);

  let left = roll;

  for (const choice of STEPS) {
    if (left < choice.weight) return choice.run(run);

    left -= choice.weight;
  }

  return undefined;
};

/**
 * Runs `runs` random sequences of `steps` against the driver, each on a programme and customer
 * of its own, checking expiry against the lots model at every daily run and at the end, and
 * answers what it saw. Every third run shortens the programme's expiry half way.
 */
export const expiryFuzz = async (
  driver: LoyaltyDriver,
  options: { runs: number; steps: number; seed: number },
): Promise<FuzzSeen> => {
  const random = randomOf(options.seed);
  const member = driver.member();
  const sales = driver.plugin(driver.plugins[0]);
  const seen: FuzzSeen = { dailies: 0, expired: 0, later: 0 };

  await inOrder(
    Array.from({ length: options.runs }, (_, index) => index),
    async (index) => {
      const program = await member.loyaltyPrograms.create({
        name: `Fuzz ${index}`,
        pointValue: 1,
        plugins: [driver.plugins[0]],
        expiryMonths: 2,
      });

      const ownerId = await driver.owner('customer');

      const run: Run = {
        name: `seed ${options.seed} run ${index}`,
        random,
        sales,
        member,
        owner: { programId: program.id, ownerType: 'customer', ownerId },
        lots: newLots(),
        balance: 0,
        expired: 0,
        keys: 0,
        earns: [],
        spends: [],
        shortened: index % 3 === 2,
        seen,
      };

      await inOrder(
        Array.from({ length: options.steps }, (_, at) => at),
        async (at) => {
          if (run.shortened && at === Math.floor(options.steps / 2)) {
            await member.loyaltyPrograms.update({ id: program.id, expiryMonths: 1 });
          }

          await step(driver, run, at);
        },
      );
      await driver.advance({ months: 3 });
      await daily(driver, run, 'at the end');
    },
  );

  return seen;
};
