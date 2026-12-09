import { type LoyaltyOwnerType, pointsToExpire, tiersByThreshold } from '@erxes/core-contract';
import {
  addEntry,
  dropBalance,
  entriesOf,
  expirySums,
  type Ledger,
  lockBalance,
  ownerKey,
  publish,
  tierNow,
} from './ledger';

// What core does on its own: the daily job, and moving points when contacts merge.

/** Core's own entry fields: no key, record, note or member. */
const coreEntry = {
  expiresAt: null,
  reversesId: null,
  source: 'core',
  dedupeKey: null,
  targetType: null,
  targetId: null,
  note: null,
  createdBy: null,
};

/**
 * The daily job, for every organisation: one `expire` entry per owner and programme with points
 * due (none on a second run), and tiers again where a window decides them.
 */
export const runDaily = (ledger: Ledger) => {
  for (const row of ledger.balances.values()) {
    const program = ledger.programs.get(row.programId);

    if (!program) continue;

    const sums = expirySums(entriesOf(ledger, row), ledger.clock.now);
    const points = pointsToExpire({ balance: row.balance, ...sums });
    const previousTier = row.tier;

    const entry =
      points > 0
        ? addEntry(ledger, row.orgId, {
            ...coreEntry,
            programId: row.programId,
            ownerType: row.ownerType,
            ownerId: row.ownerId,
            kind: 'expire',
            amount: -points,
          })
        : null;

    row.balance -= points;

    if (program.tierWindowMonths) row.tier = tierNow(ledger, program, row);

    if (entry || row.tier !== previousTier) publish(ledger, row, previousTier, entry);
  }
};

const later = (first: Date | null, second: Date | null) =>
  first && second ? (first > second ? first : second) : (first ?? second);

/**
 * Merges `mergedId` into `keepId`, as core does when contacts merge: in each programme the
 * merged owner's entries move to the one kept, the balances and points earned add up, the later
 * activity stays, the tier is checked again (thresholds) or the kept one's stays (else the
 * merged one's), and one `merge` entry names the merged owner. The merged owner is gone after.
 */
export const mergeOwners = (
  ledger: Ledger,
  orgId: string,
  merge: { ownerType: LoyaltyOwnerType; keepId: string; mergedId: string },
) => {
  const { ownerType, keepId, mergedId } = merge;

  const merged = [...ledger.balances.values()].filter(
    (row) => row.orgId === orgId && row.ownerType === ownerType && row.ownerId === mergedId,
  );

  for (const entry of ledger.entries) {
    if (entry.orgId === orgId && entry.ownerType === ownerType && entry.ownerId === mergedId) {
      entry.ownerId = keepId;
    }
  }

  for (const from of merged) {
    const program = ledger.programs.get(from.programId);

    if (!program) continue;

    const row = lockBalance(ledger, program, ownerType, keepId);
    const previousTier = row.tier;

    row.balance += from.balance;
    row.earnedLifetime += from.earnedLifetime;
    row.lastActivityAt = later(row.lastActivityAt, from.lastActivityAt);
    row.tier = tiersByThreshold(program.tiers)
      ? tierNow(ledger, program, row)
      : (row.tier ?? from.tier);
    dropBalance(ledger, from);

    const entry = addEntry(ledger, orgId, {
      ...coreEntry,
      programId: program.id,
      ownerType,
      ownerId: keepId,
      kind: 'merge',
      amount: 0,
      targetType: ownerType,
      targetId: mergedId,
    });

    publish(ledger, row, previousTier, entry);
  }

  ledger.gone.add(ownerKey(orgId, ownerType, mergedId));
};
