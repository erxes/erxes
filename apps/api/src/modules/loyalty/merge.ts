import { type LoyaltyOwnerType, tiersByThreshold } from '@erxes/core-contract';
import { type Db, loyaltyBalances, loyaltyEntries, newId } from '@erxes/core-db';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { inOrder } from '~/lib/sequence';
import { oneRow } from '~/lib/rows';
import { type BalanceRow, balanceOf, type Owner } from './balances';
import { type Change, publishChanged } from './changes';
import { type ProgramRow, programsById, startingTier } from './programRows';
import { tierNow } from './tiers';

// Contacts merging: the merged owner's points go to the one kept, in the merge's transaction.

const later = (first: Date | null, second: Date | null) =>
  first && second ? (first > second ? first : second) : (first ?? second);

/**
 * The merged owner's balances, and the kept owner's in the same programmes (made at zero where
 * missing), locked in the key's order as every other write locks balances.
 */
const lockBoth = async (tx: Db, kept: Owner, mergedId: string, programs: ProgramRow[]) => {
  await tx
    .insert(loyaltyBalances)
    .values(
      programs.map((program) => ({ programId: program.id, ...kept, tier: startingTier(program) })),
    )
    .onConflictDoNothing();

  return tx
    .select()
    .from(loyaltyBalances)
    .where(
      and(
        eq(loyaltyBalances.ownerType, kept.ownerType),
        inArray(loyaltyBalances.ownerId, [kept.ownerId, mergedId]),
        inArray(
          loyaltyBalances.programId,
          programs.map((program) => program.id),
        ),
      ),
    )
    .orderBy(asc(loyaltyBalances.ownerId), asc(loyaltyBalances.programId))
    .for('update');
};

/**
 * Adds the merged balance to the kept one: points and points earned add up, the later activity
 * stays, a threshold tier is checked again, else the kept tier stays (or the merged one's).
 */
const addUp = async (tx: Db, program: ProgramRow, from: BalanceRow, to: BalanceRow, now: Date) => {
  const earnedLifetime = to.earnedLifetime + from.earnedLifetime;

  const tier = tiersByThreshold(program.tiers)
    ? await tierNow(tx, program, { ...to, earnedLifetime }, now)
    : (to.tier ?? from.tier);

  return oneRow(
    await tx
      .update(loyaltyBalances)
      .set({
        balance: to.balance + from.balance,
        earnedLifetime,
        tier,
        lastActivityAt: later(to.lastActivityAt, from.lastActivityAt),
      })
      .where(balanceOf(program.id, to))
      .returning(),
  );
};

/** The `merge` entry on the kept owner: no points, the merged owner as its record. */
const mergeEntry = async (tx: Db, programId: string, kept: Owner, mergedId: string, now: Date) =>
  oneRow(
    await tx
      .insert(loyaltyEntries)
      .values({
        id: newId(),
        programId,
        ...kept,
        kind: 'merge',
        amount: 0,
        source: 'core',
        targetType: kept.ownerType,
        targetId: mergedId,
        createdAt: now,
      })
      .returning(),
  );

/** One merged owner into the kept one, in every programme where it holds a balance. */
const mergeOwner = async (tx: Db, kept: Owner, mergedId: string) => {
  const merged = and(
    eq(loyaltyBalances.ownerType, kept.ownerType),
    eq(loyaltyBalances.ownerId, mergedId),
  );

  const held = await tx
    .select({ programId: loyaltyBalances.programId })
    .from(loyaltyBalances)
    .where(merged);

  const programs = await programsById(
    tx,
    held.map((row) => row.programId),
  );

  // Both owners' balances first, as the daily job and every write lock them: an expiry the job
  // is writing for the merged owner under its balance's lock is in before the entries move.
  const rows = held.length ? await lockBoth(tx, kept, mergedId, [...programs.values()]) : [];

  // The one change the ledger's trigger lets an entry take: its owner.
  await tx
    .update(loyaltyEntries)
    .set({ ownerId: kept.ownerId })
    .where(and(eq(loyaltyEntries.ownerType, kept.ownerType), eq(loyaltyEntries.ownerId, mergedId)));

  if (!rows.length) return;

  const now = new Date();
  const changes: Change[] = [];

  await inOrder(
    rows.filter((row) => row.ownerId === mergedId),
    async (from) => {
      const program = programs.get(from.programId);

      const to = rows.find(
        (row) => row.ownerId === kept.ownerId && row.programId === from.programId,
      );

      if (!program || !to) return;

      const saved = await addUp(tx, program, from, to, now);
      const entry = await mergeEntry(tx, program.id, kept, mergedId, now);

      changes.push({ row: saved, previousTier: to.tier, entry });
    },
  );

  await tx.delete(loyaltyBalances).where(merged);
  await publishChanged(tx, changes);
};

/**
 * Moves the points of `otherIds` to `keepId` as core merges customers or companies, one merged
 * owner after another: their entries (the only update the ledger takes), their balances added
 * up, and one `merge` entry naming each on the kept owner, published as `core.loyalty.changed`.
 */
export const mergeLoyalty = (
  tx: Db,
  merge: { ownerType: LoyaltyOwnerType; keepId: string; otherIds: string[] },
) =>
  inOrder(merge.otherIds, (mergedId) =>
    mergeOwner(tx, { ownerType: merge.ownerType, ownerId: merge.keepId }, mergedId),
  );
