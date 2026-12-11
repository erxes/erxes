import { z } from 'zod';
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
// and the lots model side by side: lite never expires more than lots by any daily run, never
// takes an expired point back with a reversal (the earns due still hold all it expired), and
// the two balances differ by exactly what lots expired more, less what lite's reversals of
// earns took more. Lite expires less where debits came before the earns they are counted
// against, where a spend given back went to later lots, and after a programme's expiry was
// shortened; which earns an expiry took points of can differ too, so a reversal can take more
// or less than lots would of one earn, never an expired point.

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
  /** What lite may still reverse of it, as far as the fuzz knows. */
  left: number;
  /** Its points less what reversals took. */
  held: number;
  /** An earn's expiry, epoch ms; null: a spend, or an earn that never expires. */
  expiresAt: number | null;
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
  /** What lite's reversals of earns took beyond what lots' took. */
  reversedMore: number;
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
  run.earns.push({
    key: dedupeKey,
    entryId: written.entry.id,
    left: points,
    held: points,
    expiresAt,
  });
  run.balance = written.balance.balance;
};

const spend = async (run: Run) => {
  const most = spendable(run);

  if (most <= 0) return;

  const points = between(run, 1, most);
  const dedupeKey = nextKey(run, 'spend');
  const written = await run.sales.loyalty.spend({ ...run.owner, points, dedupeKey });

  spendLots(run.lots, points, written.entry.id);
  run.spends.push({
    key: dedupeKey,
    entryId: written.entry.id,
    left: points,
    held: points,
    expiresAt: null,
  });
  run.balance = written.balance.balance;
};

/** Lite's answer when less than asked is left of an earn: some of it expired. */
const Exceeds = z.object({ code: z.literal('REVERSE_EXCEEDS'), data: z.object({ left: z.int() }) });

/** Lite's reversal of `points` of the item, or of all that is left past what it says is left. */
const reverseIn = async (run: Run, item: Reversible, points: number | undefined) => {
  const reversal = (asked: number | undefined) =>
    run.sales.loyalty.reverse({
      reverses: item.key,
      dedupeKey: nextKey(run, 'reverse'),
      points: asked,
    });

  try {
    return await reversal(points);
  } catch (error) {
    const exceeds = Exceeds.safeParse(error);

    if (!exceeds.success || (points !== undefined && exceeds.data.data.left >= points)) throw error;

    item.left = exceeds.data.data.left;

    return item.left > 0 ? reversal(undefined) : null;
  }
};

/**
 * Reverses part of a random earn or spend that has some left, or all that is left; `undo` does
 * it in lots and answers what lots took.
 */
const reverse = async (
  run: Run,
  among: Reversible[],
  undo: (entryId: string, points: number) => number,
) => {
  const open = among.filter((item) => item.left > 0);
  const item = open[between(run, 0, open.length - 1)];

  if (!item) return;

  const written = await reverseIn(
    run,
    item,
    run.random() < 0.2 ? undefined : between(run, 1, item.left),
  );

  if (!written) return;

  const reversed = Math.abs(written.entry.amount);

  run.reversedMore += reversed - undo(item.entryId, reversed);
  item.left -= reversed;
  item.held -= reversed;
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

/** What the earns due by `now` still hold: their points less what reversals took. */
const heldDue = (run: Run, now: number) =>
  run.earns
    .filter((item) => item.expiresAt !== null && item.expiresAt <= now)
    .reduce((sum, item) => sum + item.held, 0);

/** Runs the daily job in both and compares what each expired so far. */
const daily = async (driver: LoyaltyDriver, run: Run, step: string) => {
  await driver.daily();

  const now = (await driver.now()).getTime();

  expireLots(run.lots, now);

  const page = await run.sales.loyalty.entries({ ...run.owner, kind: 'expire', limit: 100 });
  const expired = page.data.reduce((sum, entry) => sum - entry.amount, 0);

  run.balance = (await balanceIn(run.sales, run.owner)).balance;

  if (expired > run.lots.expired) {
    throw new Error(
      `${run.name} ${step}: lite expired ${expired}, more than lots' ${run.lots.expired}`,
    );
  }

  // Expiries take points of earns due, which reversals then never take again.
  if (expired > heldDue(run, now)) {
    throw new Error(
      `${run.name} ${step}: lite expired ${expired}, more than its earns due hold after reversals`,
    );
  }

  expectMatch(
    run.balance - lotsBalance(run.lots),
    run.lots.expired - expired - run.reversedMore,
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
      reverse(run, run.spends, (entryId, points) => {
        returnSpend(run.lots, entryId, points);

        return points;
      }),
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
        reversedMore: 0,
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
