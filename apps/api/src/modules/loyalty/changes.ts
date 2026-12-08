import type { Db, loyaltyEntries } from '@erxes/core-db';
import { publishCoreEvents } from '~/modules/events/events.service';
import type { BalanceRow } from './balances';

export type EntryRow = typeof loyaltyEntries.$inferSelect;

/** A balance as a write left it: its tier before, and the entry written (none for a tier alone). */
export interface Change {
  row: Pick<BalanceRow, 'programId' | 'ownerType' | 'ownerId' | 'balance' | 'tier'>;
  previousTier: string | null;
  entry: EntryRow | null;
}

/**
 * `core.loyalty.changed` for each change, about its owner (automations run on the customer or
 * company), in the write's transaction: it goes out once the write commits.
 */
export const publishChanged = (tx: Db, changes: Change[]) =>
  publishCoreEvents(
    tx,
    changes.map(({ row, previousTier, entry }) => ({
      type: 'core.loyalty.changed' as const,
      subjectType: row.ownerType,
      subjectId: row.ownerId,
      payload: {
        programId: row.programId,
        ownerType: row.ownerType,
        ownerId: row.ownerId,
        balance: row.balance,
        tier: row.tier,
        previousTier,
        entry,
      },
    })),
  );
