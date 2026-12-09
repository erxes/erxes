import { pointsToExpire, tierFor } from '@erxes/core-contract';
import {
  type Db,
  loyaltyBalances,
  loyaltyEntries,
  loyaltyPrograms,
  newId,
  withOrg,
  withSystem,
} from '@erxes/core-db';
import { and, asc, eq, exists, getTableColumns, gt, isNotNull, lte, or, sql } from 'drizzle-orm';
import { inOrder, repeatWhile } from '~/lib/sequence';
import { logger } from '~/logger';
import { defineSchedule } from '~/modules/jobs/jobs';
import { type BalanceRow, rowKey, saveBalances } from './balances';
import { type EntryRow, publishChanged } from './changes';
import { expirySums } from './expiry';
import { programsById } from './programRows';
import { BATCH, windowEarned } from './tiers';

// The one daily job: points past their date expire (one `expire` entry per owner and programme,
// none on a second run), and tiers a window decides move as earnings fall out of it. Archived
// programmes too. No lots: the formula reads the entries (`./expiry`).

const log = logger.child({ component: 'loyalty' });

type RowKey = Pick<BalanceRow, 'programId' | 'ownerType' | 'ownerId'>;

/**
 * The next `BATCH` balances after `after` the run looks at, locked in the key's order: those
 * where, since the run that last checked them (`dailyCheckedAt`), an earn came due while points
 * are left, or an earn left the programme's tier window. The rest have nothing new.
 */
const dueBalances = (tx: Db, now: Date, after: RowKey | null) => {
  const balances = loyaltyBalances;
  const entries = loyaltyEntries;
  const checked = sql`coalesce(${balances.dailyCheckedAt}, '-infinity'::timestamptz)`;

  // An earn's tier window ends at its time plus the window's months (`monthsLater`, in UTC).
  const windowEnd = sql`((${entries.createdAt} at time zone 'UTC') + make_interval(months => ${loyaltyPrograms.tierWindowMonths})) at time zone 'UTC'`;

  const earnsOfBalance = and(
    eq(entries.programId, balances.programId),
    eq(entries.ownerType, balances.ownerType),
    eq(entries.ownerId, balances.ownerId),
    eq(entries.kind, 'earn'),
  );

  const earnDue = tx
    .select({ id: entries.id })
    .from(entries)
    .where(and(earnsOfBalance, lte(entries.expiresAt, now), gt(entries.expiresAt, checked)));

  const earnLeftWindow = tx
    .select({ id: entries.id })
    .from(entries)
    .where(and(earnsOfBalance, sql`${windowEnd} <= ${now}`, sql`${windowEnd} > ${checked}`));

  return tx
    .select(getTableColumns(balances))
    .from(balances)
    .innerJoin(loyaltyPrograms, eq(loyaltyPrograms.id, balances.programId))
    .where(
      and(
        after
          ? sql`(${balances.ownerType}, ${balances.ownerId}, ${balances.programId}) > (${after.ownerType}, ${after.ownerId}, ${after.programId})`
          : undefined,
        or(
          and(isNotNull(loyaltyPrograms.tierWindowMonths), exists(earnLeftWindow)),
          and(gt(balances.balance, 0), exists(earnDue)),
        ),
      ),
    )
    .orderBy(asc(balances.ownerType), asc(balances.ownerId), asc(balances.programId))
    .limit(BATCH)
    .for('update', { of: balances });
};

/**
 * Marks these balances checked at `now`: everything due by then is expired. A balance always
 * holds at least what is due less debits, so nothing due stays behind for a later run.
 */
const markChecked = async (tx: Db, rows: RowKey[], now: Date) => {
  if (!rows.length) return;

  const keys = rows.map((row) => sql`(${row.programId}, ${row.ownerType}, ${row.ownerId})`);

  await tx
    .update(loyaltyBalances)
    .set({ dailyCheckedAt: now })
    .where(
      sql`(${loyaltyBalances.programId}, ${loyaltyBalances.ownerType}, ${loyaltyBalances.ownerId}) in (${sql.join(keys, sql`, `)})`,
    );
};

/**
 * One `expire` entry per balance with points due, by `rowKey`, written while the batch holds
 * those balances' locks (`dueBalances`): a merge, which takes them before it moves entries,
 * moves the entry with the rest.
 */
const writeExpiries = async (tx: Db, due: { row: BalanceRow; points: number }[], now: Date) => {
  if (!due.length) return new Map<string, EntryRow>();

  const entries = await tx
    .insert(loyaltyEntries)
    .values(
      due.map(({ row, points }) => ({
        id: newId(),
        programId: row.programId,
        ownerType: row.ownerType,
        ownerId: row.ownerId,
        kind: 'expire' as const,
        amount: -points,
        source: 'core',
        createdAt: now,
      })),
    )
    .returning();

  return new Map(entries.map((entry) => [rowKey(entry), entry]));
};

/** One batch of the organisation's balances: the last one when more may follow. */
const dailyBatch = async (tx: Db, now: Date, after: RowKey | null) => {
  const rows = await dueBalances(tx, now, after);

  if (!rows.length) return null;

  const sums = await expirySums(tx, rows, now);
  const earned = await windowEarned(tx, rows, now);
  const programs = await programsById(tx, [...new Set(rows.map((row) => row.programId))]);

  const changes = rows.flatMap((row) => {
    const program = programs.get(row.programId);
    const sum = sums.get(rowKey(row));
    const points = sum ? pointsToExpire({ balance: row.balance, ...sum }) : 0;

    const tier = program?.tierWindowMonths
      ? tierFor(program.tiers, earned.get(rowKey(row)) ?? 0)
      : row.tier;

    return points > 0 || tier !== row.tier
      ? [{ row, points, saved: { ...row, balance: row.balance - points, tier } }]
      : [];
  });

  const expired = await writeExpiries(
    tx,
    changes.filter((change) => change.points > 0),
    now,
  );

  await saveBalances(
    tx,
    changes.map((change) => change.saved),
  );
  await markChecked(tx, rows, now);
  await publishChanged(
    tx,
    changes.map(({ row, saved }) => ({
      row: saved,
      previousTier: row.tier,
      entry: expired.get(rowKey(row)) ?? null,
    })),
  );

  const last = rows.at(-1);

  return rows.length === BATCH && last ? last : null;
};

/**
 * The daily run at `now`, for every organisation with loyalty programmes, a batch of balances
 * per transaction. One organisation that fails is logged and doesn't stop the rest.
 */
export const runDaily = async (now: Date) => {
  const orgs = await withSystem('loyalty: daily', (tx) =>
    tx.selectDistinct({ orgId: loyaltyPrograms.orgId }).from(loyaltyPrograms),
  );

  await inOrder(orgs, async ({ orgId }) => {
    let after: RowKey | null = null;

    try {
      await repeatWhile(Number.MAX_SAFE_INTEGER, async () => {
        after = await withOrg(orgId, (tx) => dailyBatch(tx, now, after));

        return after !== null;
      });
    } catch (error) {
      log.error({ err: error, orgId }, 'the daily loyalty run failed for an organisation');
    }
  });
};

/** Every day: expiry, and tiers a window decides. */
export const loyaltyDaily = defineSchedule({
  queue: 'loyalty.daily',
  cron: '10 1 * * *',
  timeoutSeconds: 3600,
  run: () => runDaily(new Date()),
});
