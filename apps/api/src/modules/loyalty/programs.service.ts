import { loyaltyProgramIssues } from '@erxes/core-contract';
import { caller, type Db, loyaltyPrograms, newId } from '@erxes/core-db';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { wholeList } from '~/lib/keyset';
import { oneRow } from '~/lib/rows';
import { recordAudit } from '~/modules/audit/audit.service';
import { type ProgramRow, usableProgram, usedBy } from './programRows';
import { recheckTiers } from './tiers';

// Loyalty programmes: members with loyalty.manage set them up, a plugin reads those that name it.
// Their times come from the clock every loyalty time reads (`new Date()`).

type ProgramFields = Partial<
  Pick<
    ProgramRow,
    'name' | 'pointValue' | 'plugins' | 'expiryMonths' | 'tiers' | 'tierWindowMonths'
  >
>;

/** The programmes the caller may use, oldest first; archived ones only when asked. */
export const listPrograms = async (tx: Db, input: { includeArchived?: boolean }) => ({
  data: await wholeList((limit) =>
    tx
      .select()
      .from(loyaltyPrograms)
      .where(
        and(
          usedBy(caller()),
          input.includeArchived ? undefined : isNull(loyaltyPrograms.archivedAt),
        ),
      )
      .orderBy(asc(loyaltyPrograms.createdAt), asc(loyaltyPrograms.id))
      .limit(limit),
  ),
});

export const createProgram = async (
  tx: Db,
  input: ProgramFields & { name: string; pointValue: number },
) => {
  const now = new Date();

  return oneRow(
    await tx
      .insert(loyaltyPrograms)
      .values({ ...input, id: newId(), createdAt: now, updatedAt: now })
      .returning(),
  );
};

/**
 * Changes the fields sent. The programme as it would be keeps the tier rules (400 INVALID_INPUT
 * otherwise), checked on it locked, so a change at the same time is checked on this one; writes
 * in flight finish first, and later ones read the change. New tiers or a new window recheck its
 * owners' tiers. A new `expiryMonths` applies to later earns only.
 */
export const updateProgram = async (tx: Db, { id, ...changes }: ProgramFields & { id: string }) => {
  const program = await usableProgram(tx, id, 'update');

  const issues = loyaltyProgramIssues({
    tiers: changes.tiers ?? program.tiers,
    tierWindowMonths:
      changes.tierWindowMonths === undefined ? program.tierWindowMonths : changes.tierWindowMonths,
  });

  if (issues.length) throw fail('INVALID_INPUT', 'The request is not valid', { issues });

  const now = new Date();

  const updated = oneRow(
    await tx
      .update(loyaltyPrograms)
      .set({ ...changes, updatedAt: now })
      .where(eq(loyaltyPrograms.id, id))
      .returning(),
  );

  if (changes.tiers !== undefined || changes.tierWindowMonths !== undefined) {
    await recheckTiers(tx, updated, now);
  }

  return updated;
};

/**
 * Archives the programme once, in the audit log; archiving it again changes nothing. Writes in
 * flight finish first; later ones find it archived.
 */
export const archiveProgram = async (tx: Db, id: string) => {
  const program = await usableProgram(tx, id, 'update');

  if (program.archivedAt) return program;

  const now = new Date();

  const archived = oneRow(
    await tx
      .update(loyaltyPrograms)
      .set({ archivedAt: now, updatedAt: now })
      .where(eq(loyaltyPrograms.id, id))
      .returning(),
  );

  await recordAudit(tx, {
    action: 'loyalty_program.archived',
    targetType: 'loyalty_program',
    targetId: id,
    targetLabel: archived.name,
  });

  return archived;
};
