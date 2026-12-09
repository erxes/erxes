import { caller, type Db, loyaltyBalances, loyaltyEntries, newId } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { oneRow } from '~/lib/rows';
import { type BalanceRow, balanceOf, lockBalance, type Owner } from './balances';
import { type EntryRow, publishChanged } from './changes';
import { balancesOf, withNextExpiry } from './expiry';
import { loyaltySource, programOf, type ProgramRow } from './programRows';
import { tierNow } from './tiers';

// The ledger's writes: one entry and the balance changed with it, under the balance's lock, in
// the caller's transaction. A dedupe key from the same caller again answers what it wrote.

/**
 * What a repeat of a key must ask again: what the entry it wrote has. A reversal of all that is
 * left leaves the points out.
 */
type Asked = Pick<EntryRow, 'kind' | 'programId' | 'ownerType' | 'ownerId'> &
  Partial<Pick<EntryRow, 'amount' | 'reversesId'>>;

/** The caller's entry under `key`, if it wrote one. */
export const keyedEntry = async (tx: Db, key: string) => {
  const [entry] = await tx
    .select()
    .from(loyaltyEntries)
    .where(
      and(eq(loyaltyEntries.source, loyaltySource(caller())), eq(loyaltyEntries.dedupeKey, key)),
    )
    .limit(1);

  return entry ?? null;
};

const asks = (stored: EntryRow, asked: Asked) =>
  stored.kind === asked.kind &&
  stored.programId === asked.programId &&
  stored.ownerType === asked.ownerType &&
  stored.ownerId === asked.ownerId &&
  (asked.amount === undefined || stored.amount === asked.amount) &&
  (asked.reversesId === undefined || stored.reversesId === asked.reversesId);

/**
 * What the first call with the caller's `key` wrote, with the balance as it is now; null for a
 * new key; 409 DEDUPE_MISMATCH when the key came with another request.
 */
export const repeatOf = async (tx: Db, key: string, asked: Asked) => {
  const stored = await keyedEntry(tx, key);

  if (!stored) return null;

  if (!asks(stored, asked)) {
    throw fail('DEDUPE_MISMATCH', 'This dedupeKey was sent before with another request');
  }

  // The caller's own entry: each write checked who may use its programme before it asked.
  const program = await programOf(tx, stored.programId);

  return { entry: stored, balance: oneRow(await balancesOf(tx, stored, [program])) };
};

/** 409 INSUFFICIENT_POINTS unless the balance covers `points`: nothing takes it below zero. */
export const checkCovers = (balance: number, points: number) => {
  const available = Math.max(0, balance);

  if (points > available) {
    throw fail('INSUFFICIENT_POINTS', `Only ${available} points can be spent`, { available });
  }
};

type NewEntry = Pick<
  typeof loyaltyEntries.$inferInsert,
  | 'kind'
  | 'expiresAt'
  | 'reversesId'
  | 'source'
  | 'dedupeKey'
  | 'targetType'
  | 'targetId'
  | 'note'
  | 'createdBy'
>;

export interface Write {
  program: ProgramRow;
  owner: Owner;
  /** The caller's dedupe key and what a repeat of it asks; null for an adjustment without one. */
  key: { value: string; asked: Asked } | null;
  /** The entry's signed points, on the locked balance; throws the write's own refusal. */
  points: (row: BalanceRow) => Promise<number> | number;
  entry: (now: Date) => NewEntry;
  /** Whether the points count as earned (tiers, `earnedLifetime`): earns and their reversals. */
  earned: boolean;
  /** After a new entry, not a repeat: an adjustment's audit entry. */
  afterWrite?: (entry: EntryRow) => Promise<void>;
}

/** A key another write took between the check and the insert: what that one wrote, or 409. */
const raced = async (tx: Db, key: Write['key']) => {
  const repeat = key && (await repeatOf(tx, key.value, key.asked));

  if (!repeat) throw new Error('A loyalty entry was neither written nor found under its key');

  return repeat;
};

/**
 * Locks the owner's balance, answers a repeat of the key (checked again under the lock, and by
 * the unique index when two owners race for one key), applies the write's own rule, appends the
 * entry, changes the balance with it and publishes `core.loyalty.changed`.
 */
export const writeEntry = async (tx: Db, write: Write) => {
  const { program, owner, key } = write;
  const row = await lockBalance(tx, program, owner);
  const repeat = key && (await repeatOf(tx, key.value, key.asked));

  if (repeat) return repeat;

  const points = await write.points(row);
  const now = new Date();

  const [entry] = await tx
    .insert(loyaltyEntries)
    .values({
      ...write.entry(now),
      id: newId(),
      programId: program.id,
      ...owner,
      amount: points,
      createdAt: now,
    })
    .onConflictDoNothing()
    .returning();

  if (!entry) return raced(tx, key);

  const earned = write.earned ? points : 0;
  const balance = row.balance + points;
  const earnedLifetime = row.earnedLifetime + earned;

  const tier = earned ? await tierNow(tx, program, { ...row, earnedLifetime }, now) : row.tier;
  // Points a reversed spend gives back may be past their date: the daily run checks again.
  const givesBack = entry.kind === 'reverse' && points > 0;

  const saved = oneRow(
    await tx
      .update(loyaltyBalances)
      .set({
        balance,
        earnedLifetime,
        tier,
        lastActivityAt: now,
        ...(givesBack && { dailyCheckedAt: null }),
      })
      .where(balanceOf(program.id, owner))
      .returning(),
  );

  await publishChanged(tx, [{ row: saved, previousTier: row.tier, entry }]);
  await write.afterWrite?.(entry);

  return { entry, balance: await withNextExpiry(tx, saved) };
};
