import { type LoyaltyOwnerType, pointsToExpire } from '@erxes/core-contract';
import { type Db, loyaltyBalances, loyaltyEntries } from '@erxes/core-db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { type BalanceRow, type Owner, rowKey, zeroRow } from './balances';
import type { ProgramRow } from './programRows';

// Expiry without lots. Points are spent soonest-expiring first, so what is due and not spent is
// what earns due add up to (each less its own reversals) less every debit, never more than the
// balance (`pointsToExpire`). These are the formula's sums, from the entries.

/**
 * What the formula counts as debits: spends, earlier expiries and negative adjustments, less
 * what reversals of spends gave back (a reversal has the opposite sign of what it reverses).
 */
const DEBIT = sql.raw(
  `(kind in ('spend', 'expire') or (kind = 'adjust' and amount < 0) or (kind = 'reverse' and amount > 0))`,
);

/**
 * `mine`: these owners' entries; `reversed`: what reversals took back of each of them. A
 * reversal is its entry's owner's (merges move both).
 */
const entriesOf = (owners: Owner[]) => sql`
  mine as (
    select id, program_id, owner_type, owner_id, kind, amount, expires_at, reverses_id
    from ${loyaltyEntries}
    where (owner_type, owner_id) in (${sql.join(
      owners.map((owner) => sql`(${owner.ownerType}, ${owner.ownerId})`),
      sql`, `,
    )})
  ),
  reversed as (
    select reverses_id as id, sum(amount) as points
    from mine
    where kind = 'reverse'
    group by reverses_id
  )`;

type FirstDue = {
  programId: string;
  /** The expiry date, in epoch milliseconds. */
  at: number;
  earnedDue: number;
  debits: number;
};

/**
 * In each programme, the first expiry date (past ones not yet run included) by which earns,
 * less what reversals took back of them, outweigh every debit, with the two sums there.
 */
const firstDue = async (tx: Db, owner: Owner, programIds: string[]) => {
  const { rows } = await tx.execute<FirstDue>(sql`
    with ${entriesOf([owner])},
    debits as (
      select program_id, sum(-amount) as points from mine where ${DEBIT} group by program_id
    ),
    due as (
      select mine.program_id, mine.expires_at,
        sum(mine.amount + coalesce(reversed.points, 0)) as points
      from mine left join reversed on reversed.id = mine.id
      where mine.kind = 'earn' and mine.expires_at is not null
        and mine.program_id in (${sql.join(
          programIds.map((id) => sql`${id}`),
          sql`, `,
        )})
      group by mine.program_id, mine.expires_at
    ),
    running as (
      select program_id, expires_at,
        sum(points) over (partition by program_id order by expires_at) as earned
      from due
    )
    select distinct on (running.program_id) running.program_id as "programId",
      (extract(epoch from running.expires_at) * 1000)::bigint as at,
      running.earned::bigint as "earnedDue",
      coalesce(debits.points, 0)::bigint as debits
    from running left join debits on debits.program_id = running.program_id
    where running.earned > coalesce(debits.points, 0)
    order by running.program_id, running.expires_at
  `);

  return new Map(rows.map((row) => [row.programId, row]));
};

/** The next points to expire and when, as the daily job will take them; null: none. */
const nextOf = (row: { balance: number }, due: FirstDue | undefined) => {
  if (!due) return null;

  const points = pointsToExpire({
    balance: row.balance,
    earnedDue: due.earnedDue,
    debits: due.debits,
  });

  return points > 0 ? { points, at: new Date(due.at) } : null;
};

/** The owner's balance in each programme, zeros where nothing was written, with its next expiry. */
export const balancesOf = async (tx: Db, owner: Owner, programs: ProgramRow[]) => {
  if (!programs.length) return [];

  const ids = programs.map((program) => program.id);

  const rows = await tx
    .select()
    .from(loyaltyBalances)
    .where(
      and(
        eq(loyaltyBalances.ownerType, owner.ownerType),
        eq(loyaltyBalances.ownerId, owner.ownerId),
        inArray(loyaltyBalances.programId, ids),
      ),
    );

  const stored = new Map(rows.map((row) => [row.programId, row]));
  const dues = await firstDue(tx, owner, ids);

  return programs.map((program) => {
    const row = stored.get(program.id) ?? zeroRow(program, owner);

    return { ...row, nextExpiry: nextOf(row, dues.get(program.id)) };
  });
};

/** A balance row as the API answers it: with its next expiry. */
export const withNextExpiry = async (tx: Db, row: BalanceRow) => {
  const dues = await firstDue(tx, row, [row.programId]);

  return { ...row, nextExpiry: nextOf(row, dues.get(row.programId)) };
};

type Sums = {
  programId: string;
  ownerType: LoyaltyOwnerType;
  ownerId: string;
  earnedDue: number;
  debits: number;
};

/** The formula's sums at `now` for each of these balances, by `rowKey`. */
export const expirySums = async (tx: Db, rows: BalanceRow[], now: Date) => {
  const { rows: sums } = await tx.execute<Sums>(sql`
    with ${entriesOf(rows)}
    select program_id as "programId", owner_type as "ownerType", owner_id as "ownerId",
      coalesce(sum(amount + coalesce(reversed.points, 0)) filter (
        where kind = 'earn' and expires_at <= ${now.toISOString()}::timestamptz
      ), 0)::bigint as "earnedDue",
      coalesce(sum(-amount) filter (where ${DEBIT}), 0)::bigint as debits
    from mine left join reversed on reversed.id = mine.id
    group by program_id, owner_type, owner_id
  `);

  return new Map(sums.map((sum) => [rowKey(sum), sum]));
};
