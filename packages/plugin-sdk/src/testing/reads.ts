import type { LoyaltyEntriesQuery, LoyaltyOwnerType } from '@erxes/core-contract';
import type { z } from 'zod';
import {
  balanceOut,
  type DoubleContext,
  type EntryRow,
  fail,
  type Ledger,
  mayUse,
  peekBalance,
  type ProgramRow,
  usableProgram,
} from './ledger';

// The reads, as core answers them: programmes oldest first, a balance per programme the caller
// may see, and entries newest first with core's keyset paging.

const byAge = (a: { createdAt: Date; seq: number }, b: { createdAt: Date; seq: number }) =>
  a.createdAt.getTime() - b.createdAt.getTime() || a.seq - b.seq;

/** The organisation's programmes the caller may see, oldest first. */
export const listPrograms = (
  ledger: Ledger,
  context: DoubleContext,
  input: { includeArchived?: boolean },
) => ({
  data: [...ledger.programs.values()]
    .filter(
      (program) =>
        program.orgId === context.orgId &&
        mayUse(program, context.caller) &&
        (input.includeArchived === true || !program.archivedAt),
    )
    .toSorted(byAge),
});

/** One row per live programme the caller may see, or `programId`'s, zeros where none. */
export const balances = (
  ledger: Ledger,
  context: DoubleContext,
  input: { ownerType: LoyaltyOwnerType; ownerId: string; programId?: string },
) => {
  const programs: ProgramRow[] = input.programId
    ? [usableProgram(ledger, context, input.programId)]
    : listPrograms(ledger, context, {}).data;

  return {
    data: programs.map((program) =>
      balanceOut(ledger, peekBalance(ledger, program, input.ownerType, input.ownerId)),
    ),
  };
};

type EntriesQuery = z.output<typeof LoyaltyEntriesQuery>;

/** Newest first, as core's lists sort: by time, then by write order. */
const newestFirst = (a: EntryRow, b: EntryRow) => -byAge(a, b);

const matches = (ledger: Ledger, context: DoubleContext, query: EntriesQuery) => {
  const visible = new Set(
    [...ledger.programs.values()]
      .filter((program) => program.orgId === context.orgId && mayUse(program, context.caller))
      .map((program) => program.id),
  );

  return (entry: EntryRow) =>
    entry.orgId === context.orgId &&
    visible.has(entry.programId) &&
    (query.programId === undefined || entry.programId === query.programId) &&
    (query.ownerType === undefined || entry.ownerType === query.ownerType) &&
    (query.ownerId === undefined || entry.ownerId === query.ownerId) &&
    (query.targetType === undefined || entry.targetType === query.targetType) &&
    (query.targetId === undefined || entry.targetId === query.targetId) &&
    (query.kind === undefined || entry.kind === query.kind);
};

/** The cursor's entry, or null when the list starts over (inclusive) at one that is gone. */
const cursorEntry = (ledger: Ledger, context: DoubleContext, query: EntriesQuery) => {
  if (!query.cursor) return null;

  const found = ledger.entries.find(
    (entry) => entry.orgId === context.orgId && entry.id === query.cursor,
  );

  if (!found && query.cursorMode === 'exclusive') {
    throw fail('INVALID_CURSOR', 'The cursor record no longer exists');
  }

  return found ?? null;
};

/** Entries, newest first, a page at a time, as core's keyset paging answers. */
export const listEntries = (ledger: Ledger, context: DoubleContext, query: EntriesQuery) => {
  if (query.programId) usableProgram(ledger, context, query.programId);

  const rows = ledger.entries.filter(matches(ledger, context, query)).toSorted(newestFirst);
  const cursor = cursorEntry(ledger, context, query);
  const forward = query.direction === 'forward';
  const inclusive = query.cursorMode === 'inclusive';
  const at = cursor ? rows.findIndex((row) => newestFirst(row, cursor) >= 0) : -1;
  const position = at === -1 ? rows.length : at;
  const holdsCursor = cursor !== null && rows[position]?.id === cursor.id;

  // Forward reads older rows after the cursor, backward newer ones before it.
  const start = cursor ? position + (forward && holdsCursor && !inclusive ? 1 : 0) : 0;
  const end = cursor ? position + (!forward && holdsCursor && inclusive ? 1 : 0) : rows.length;
  const side = forward ? rows.slice(start) : rows.slice(0, end).toReversed();
  const page = side.slice(0, query.limit);
  const more = side.length > query.limit;
  const before = cursor !== null && (forward ? start > 0 : end < rows.length);
  const data = forward ? page : page.toReversed();

  return {
    data,
    pageInfo: {
      hasNextPage: forward ? more : before,
      hasPreviousPage: forward ? before : more,
      startCursor: data[0]?.id ?? null,
      endCursor: data[data.length - 1]?.id ?? null,
    },
    ...((!query.cursor || inclusive) && { totalCount: rows.length, totalCapped: false }),
  };
};
