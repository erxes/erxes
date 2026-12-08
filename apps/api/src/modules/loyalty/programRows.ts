import { tierFor, tiersByThreshold } from '@erxes/core-contract';
import { type Caller, caller, type Db, loyaltyPrograms } from '@erxes/core-db';
import { arrayContains, asc, eq, inArray } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';

// Loyalty programmes as the ledger reads them, and who may use which.

export type ProgramRow = typeof loyaltyPrograms.$inferSelect;

/**
 * The name loyalty writes on a caller's entries and keys their dedupe keys by: the plugin's, or
 * `core` for members, automations and core's own jobs.
 */
export const loyaltySource = (who: Caller) => (who.type === 'plugin' ? who.plugin : 'core');

/** The programmes the caller may use: a plugin those that name it; members and core every one. */
export const usedBy = (who: Caller) =>
  who.type === 'plugin' ? arrayContains(loyaltyPrograms.plugins, [who.plugin]) : undefined;

/**
 * How a read holds programmes to the end of the transaction: writes `share`, so a change waits
 * for them and they read the programme as changed; changes `update`, so they take turns.
 */
type ProgramLock = 'share' | 'update';

/**
 * The organisation's programme, or 404, whoever asks: for the caller's own entries, which a
 * plugin a programme no longer names still reverses. With `lock`, held so (`ProgramLock`).
 */
export const programOf = async (tx: Db, id: string, lock?: ProgramLock) => {
  const found = tx.select().from(loyaltyPrograms).where(eq(loyaltyPrograms.id, id)).limit(1);
  const [program] = await (lock ? found.for(lock) : found);

  if (!program) throw notFound('Loyalty programme');

  return program;
};

/**
 * The programme, or 404; 403 SOURCE_NOT_ALLOWED for a plugin it doesn't name. With `lock`,
 * held so (`ProgramLock`).
 */
export const usableProgram = async (tx: Db, id: string, lock?: ProgramLock) => {
  const program = await programOf(tx, id, lock);
  const who = caller();

  if (who.type === 'plugin' && !program.plugins.includes(who.plugin)) {
    throw fail('SOURCE_NOT_ALLOWED', 'This loyalty programme does not name this plugin');
  }

  return program;
};

/**
 * The organisation's programmes with these ids, by id. With `lock`, held so (`ProgramLock`):
 * only before any balance is locked, as a change locks its programme before balances.
 */
export const programsById = async (tx: Db, ids: string[], lock?: ProgramLock) => {
  const found = tx
    .select()
    .from(loyaltyPrograms)
    .where(inArray(loyaltyPrograms.id, ids))
    .orderBy(asc(loyaltyPrograms.id));

  const rows = ids.length ? await (lock ? found.for(lock) : found) : [];

  return new Map(rows.map((program) => [program.id, program]));
};

/** A new owner's tier: the one zero points reach where thresholds decide, else none. */
export const startingTier = (program: Pick<ProgramRow, 'tiers'>) =>
  tiersByThreshold(program.tiers) ? tierFor(program.tiers, 0) : null;

/** 409 PROGRAM_ARCHIVED: an archived programme takes no earn, spend, adjust or setTier. */
export const checkLive = (program: ProgramRow) => {
  if (program.archivedAt) throw fail('PROGRAM_ARCHIVED', 'This loyalty programme is archived');
};
