import { LoyaltyOwnerType, monthsLater, tierFor, tiersByThreshold } from '@erxes/core-contract';
import { type Db, loyaltyBalances, loyaltyEntries, loyaltyPrograms } from '@erxes/core-db';
import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { defineJob } from '~/modules/jobs/jobs';
import { type BalanceRow, type Owner, rowKey, saveBalances } from './balances';
import { publishChanged } from './changes';
import type { ProgramRow } from './programRows';

// Tiers. With thresholds, the tier is the highest one the points earned reach (earns less their
// reversals), all time or within the programme's window; without, `setTier` sets it.

type Held = Owner & { programId: string };

type WindowEarn = Held & {
  /** The earn less what reversals took back of it. */
  amount: number;
  /** When it was earned, in epoch milliseconds. */
  createdAt: number;
  months: number;
};

/**
 * What each of these balances earned within its programme's tier window at `now`, by `rowKey`:
 * earns whose window (`monthsLater(createdAt, tierWindowMonths)`) is still open, each less its
 * reversals. Balances of programmes without a window are left out.
 */
export const windowEarned = async (tx: Db, held: Held[], now: Date) => {
  const earned = new Map<string, number>();

  if (!held.length) return earned;

  const keys = held.map((row) => sql`(${row.programId}, ${row.ownerType}, ${row.ownerId})`);

  // A month more than the window, so the months' rule (`monthsLater`) decides at the edge.
  const { rows } = await tx.execute<WindowEarn>(sql`
    select e.program_id as "programId", e.owner_type as "ownerType", e.owner_id as "ownerId",
      (e.amount + coalesce(
        (select sum(r.amount) from ${loyaltyEntries} r where r.reverses_id = e.id), 0
      ))::bigint as amount,
      (extract(epoch from e.created_at) * 1000)::bigint as "createdAt",
      p.tier_window_months as months
    from ${loyaltyEntries} e join ${loyaltyPrograms} p on p.id = e.program_id
    where e.kind = 'earn' and p.tier_window_months is not null
      and (e.program_id, e.owner_type, e.owner_id) in (${sql.join(keys, sql`, `)})
      and e.created_at > ${now.toISOString()}::timestamptz
        - make_interval(months => p.tier_window_months + 1)
  `);

  for (const earn of rows) {
    if (monthsLater(new Date(earn.createdAt), earn.months) > now) {
      earned.set(rowKey(earn), (earned.get(rowKey(earn)) ?? 0) + earn.amount);
    }
  }

  return earned;
};

/** The tier thresholds give the balance now; a programme without them keeps the balance's own. */
export const tierNow = async (
  tx: Db,
  program: ProgramRow,
  row: Held & Pick<BalanceRow, 'earnedLifetime' | 'tier'>,
  now: Date,
) => {
  if (!tiersByThreshold(program.tiers)) return row.tier;

  if (program.tierWindowMonths === null) return tierFor(program.tiers, row.earnedLifetime);

  const earned = await windowEarned(tx, [row], now);

  return tierFor(program.tiers, earned.get(rowKey(row)) ?? 0);
};

/** Balances a recheck or the daily job takes at a time. */
export const BATCH = 500;

const After = z.object({ ownerType: LoyaltyOwnerType, ownerId: z.string() });

type After = z.infer<typeof After>;

/**
 * Rechecks the tiers of the programme's next `BATCH` balances after `after`, locked: thresholds
 * decide where the programme has them, and a key the programme lost goes. One event per tier
 * changed. Answers the last balance when more may follow.
 */
const recheckBatch = async (tx: Db, program: ProgramRow, now: Date, after: After | null) => {
  const { ownerType, ownerId } = loyaltyBalances;

  const rows = await tx
    .select()
    .from(loyaltyBalances)
    .where(
      and(
        eq(loyaltyBalances.programId, program.id),
        after
          ? sql`(${ownerType}, ${ownerId}) > (${after.ownerType}, ${after.ownerId})`
          : undefined,
      ),
    )
    .orderBy(asc(ownerType), asc(ownerId))
    .limit(BATCH)
    .for('update');

  const byThreshold = tiersByThreshold(program.tiers);
  const windowed = byThreshold && program.tierWindowMonths !== null;
  const earned = windowed ? await windowEarned(tx, rows, now) : null;

  const changes = rows.flatMap((row) => {
    const counted = earned ? (earned.get(rowKey(row)) ?? 0) : row.earnedLifetime;
    const tier = byThreshold ? tierFor(program.tiers, counted) : row.tier;
    const kept = program.tiers.some((known) => known.key === tier) ? tier : null;

    return kept === row.tier ? [] : [{ row: { ...row, tier: kept }, previousTier: row.tier }];
  });

  await saveBalances(
    tx,
    changes.map((change) => change.row),
  );
  await publishChanged(
    tx,
    changes.map((change) => ({ ...change, entry: null })),
  );

  const last = rows.at(-1);

  return rows.length === BATCH && last
    ? { ownerType: last.ownerType, ownerId: last.ownerId }
    : null;
};

/** The next batch of a programme's recheck, in a transaction of its own. */
const queueRecheck = (tx: Db, program: Pick<ProgramRow, 'id' | 'orgId'>, after: After | null) =>
  tierRecheckJob.enqueue(tx, { orgId: program.orgId, payload: { programId: program.id, after } });

/** A programme's tiers rechecked a batch at a time, after its tiers or window changed. */
export const tierRecheckJob = defineJob({
  queue: 'loyalty.tiers',
  atomic: true,
  payload: z.object({ programId: z.string(), after: After.nullable() }),
  async handle(job, tx) {
    const [program] = await tx
      .select()
      .from(loyaltyPrograms)
      .where(eq(loyaltyPrograms.id, job.payload.programId))
      .limit(1);

    if (!program) return;

    const last = await recheckBatch(tx, program, new Date(), job.payload.after);

    if (last) await queueRecheck(tx, program, last);
  },
});

/**
 * Every owner's tier again, after the programme's tiers or window changed: at once, or a batch
 * at a time in a job when there are more than a batch.
 */
export const recheckTiers = async (tx: Db, program: ProgramRow, now: Date) => {
  const owners = await tx.$count(loyaltyBalances, eq(loyaltyBalances.programId, program.id));

  if (owners > BATCH) await queueRecheck(tx, program, null);
  else await recheckBatch(tx, program, now, null);
};
