import {
  type ErrorCode,
  ERRORS,
  type LoyaltyBalance,
  LoyaltyChanged,
  type LoyaltyEntry,
  type LoyaltyOwnerType,
  type LoyaltyProgram,
  monthsLater,
  pointsToExpire,
  tierFor,
  tiersByThreshold,
} from '@erxes/core-contract';
import { ORPCError } from '@orpc/server';
import { randomBytes } from 'node:crypto';
import type { z } from 'zod';

// The double's ledger: the rows core's tables keep, in memory, and the sums core computes
// from them. Rows are the contract's records before encoding (dates as Date).

export type ProgramRow = z.input<typeof LoyaltyProgram> & { orgId: string; seq: number };

export type EntryRow = z.input<typeof LoyaltyEntry> & { orgId: string; seq: number };

export type BalanceRow = Omit<z.input<typeof LoyaltyBalance>, 'nextExpiry'> & { orgId: string };

/** Who calls the double: a plugin with its scopes, or a member with their permissions. */
export type DoubleCaller =
  | { type: 'plugin'; plugin: string; scopes: readonly string[] }
  | { type: 'member'; userId: string; permissions: readonly string[] };

export interface DoubleContext {
  orgId: string;
  caller: DoubleCaller;
}

export interface Ledger {
  programs: Map<string, ProgramRow>;
  entries: EntryRow[];
  balances: Map<string, BalanceRow>;
  /** The `core.loyalty.changed` payloads, as core publishes them, oldest first. */
  changed: { orgId: string; payload: LoyaltyChanged }[];
  /** Owners the organisation doesn't have (`orgId|type|id`). */
  gone: Set<string>;
  clock: { now: Date };
  /** Write order, so rows written at the same instant keep it. */
  seq: number;
}

export const newLedger = (now: Date): Ledger => ({
  programs: new Map(),
  entries: [],
  balances: new Map(),
  changed: [],
  gone: new Set(),
  clock: { now },
  seq: 0,
});

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTWXYZabcdefghijkmnopqrstuvwxyz';

/** A 17-character id, as core makes them. */
export const newId = () =>
  Array.from(randomBytes(17), (byte) => ALPHABET.charAt(byte % ALPHABET.length)).join('');

type DataOf<C extends ErrorCode> = (typeof ERRORS)[C] extends { data: infer S extends z.ZodType }
  ? z.input<S>
  : undefined;

/** The error core answers with: the contract's code, status and data. */
export const fail = <C extends ErrorCode>(
  code: C,
  message: string,
  ...[data]: undefined extends DataOf<C> ? [data?: DataOf<C>] : [data: DataOf<C>]
) => new ORPCError(code, { status: ERRORS[code].status, message, data, defined: true });

/** INVALID_INPUT for one field, as core answers a rule its contract can't check. */
export const invalid = (path: (string | number)[], message: string) =>
  fail('INVALID_INPUT', 'The request is not valid', { issues: [{ path, message }] });

export const ownerKey = (orgId: string, ownerType: string, ownerId: string) =>
  `${orgId}|${ownerType}|${ownerId}`;

const balanceKey = (orgId: string, programId: string, ownerType: string, ownerId: string) =>
  `${orgId}|${programId}|${ownerType}|${ownerId}`;

/** The caller's name on what it writes: the plugin's, or `core` for members. */
export const sourceOf = (caller: DoubleCaller) =>
  caller.type === 'plugin' ? caller.plugin : 'core';

/** May the caller use the programme? Members use every one, a plugin those that name it. */
export const mayUse = (program: ProgramRow, caller: DoubleCaller) =>
  caller.type === 'member' || program.plugins.includes(caller.plugin);

/**
 * The organisation's programme, or 404, whoever asks: for the caller's own entries, which a
 * plugin a programme no longer names still reverses.
 */
export const programOf = (ledger: Ledger, context: DoubleContext, id: string) => {
  const program = ledger.programs.get(id);

  if (!program || program.orgId !== context.orgId) {
    throw fail('NOT_FOUND', 'Loyalty programme not found');
  }

  return program;
};

/** The organisation's programme, or 404; 403 SOURCE_NOT_ALLOWED for a plugin it doesn't name. */
export const usableProgram = (ledger: Ledger, context: DoubleContext, id: string) => {
  const program = programOf(ledger, context, id);

  if (!mayUse(program, context.caller)) {
    throw fail('SOURCE_NOT_ALLOWED', 'This loyalty programme does not name this plugin');
  }

  return program;
};

export const checkOwner = (
  ledger: Ledger,
  orgId: string,
  ownerType: LoyaltyOwnerType,
  id: string,
) => {
  if (ledger.gone.has(ownerKey(orgId, ownerType, id))) {
    throw fail('NOT_FOUND', `${ownerType === 'customer' ? 'Customer' : 'Company'} not found`);
  }
};

export const checkLive = (program: ProgramRow) => {
  if (program.archivedAt) throw fail('PROGRAM_ARCHIVED', 'This loyalty programme is archived');
};

/** A new owner's tier: the one zero points reach where thresholds decide, else none. */
const startingTier = (program: ProgramRow) =>
  tiersByThreshold(program.tiers) ? tierFor(program.tiers, 0) : null;

/** The owner's balance row in the programme, or zeros when nothing was written. */
export const peekBalance = (
  ledger: Ledger,
  program: ProgramRow,
  ownerType: LoyaltyOwnerType,
  ownerId: string,
): BalanceRow =>
  ledger.balances.get(balanceKey(program.orgId, program.id, ownerType, ownerId)) ?? {
    orgId: program.orgId,
    programId: program.id,
    ownerType,
    ownerId,
    balance: 0,
    earnedLifetime: 0,
    tier: startingTier(program),
    lastActivityAt: null,
  };

/** The row a write changes, kept from now on (core inserts it, then locks it). */
export const lockBalance = (
  ledger: Ledger,
  program: ProgramRow,
  ownerType: LoyaltyOwnerType,
  ownerId: string,
) => {
  const row = peekBalance(ledger, program, ownerType, ownerId);

  ledger.balances.set(balanceKey(program.orgId, program.id, ownerType, ownerId), row);

  return row;
};

export const dropBalance = (ledger: Ledger, row: BalanceRow) =>
  ledger.balances.delete(balanceKey(row.orgId, row.programId, row.ownerType, row.ownerId));

/** The owner's entries in the programme, in write order. */
export const entriesOf = (
  ledger: Ledger,
  row: Pick<BalanceRow, 'orgId' | 'programId' | 'ownerType' | 'ownerId'>,
) =>
  ledger.entries.filter(
    (entry) =>
      entry.orgId === row.orgId &&
      entry.programId === row.programId &&
      entry.ownerType === row.ownerType &&
      entry.ownerId === row.ownerId,
  );

/** What reversals took back of an entry, in points. */
export const reversedOf = (entries: readonly EntryRow[], entry: EntryRow) =>
  entries
    .filter((other) => other.reversesId === entry.id)
    .reduce((sum, other) => sum + Math.abs(other.amount), 0);

/**
 * The expiry formula's sums at `at`: earns due by then, each less its own reversals, and every
 * debit (spends less their reversals, expiries, negative adjustments).
 */
export const expirySums = (entries: readonly EntryRow[], at: Date) => {
  let earnedDue = 0;
  let debits = 0;

  for (const entry of entries) {
    if (entry.kind === 'earn' && entry.expiresAt && entry.expiresAt <= at) {
      earnedDue += entry.amount - reversedOf(entries, entry);
    } else if (entry.kind === 'spend') {
      debits += -entry.amount - reversedOf(entries, entry);
    } else if (entry.kind === 'expire' || (entry.kind === 'adjust' && entry.amount < 0)) {
      debits += -entry.amount;
    }
  }

  return { earnedDue, debits };
};

/** The next points to expire and when: the first expiry date the formula takes points at. */
const nextExpiry = (ledger: Ledger, row: BalanceRow) => {
  const entries = entriesOf(ledger, row);

  const times = new Set(entries.flatMap((entry) => entry.expiresAt?.getTime() ?? []));
  const dates = [...times].toSorted((a, b) => a - b);

  for (const time of dates) {
    const at = new Date(time);
    const points = pointsToExpire({ balance: row.balance, ...expirySums(entries, at) });

    if (points > 0) return { points, at };
  }

  return null;
};

/** The balance as core answers it, with the next expiry. */
export const balanceOut = (ledger: Ledger, row: BalanceRow) => {
  const { orgId: _org, ...fields } = row;

  return { ...fields, nextExpiry: nextExpiry(ledger, row) };
};

/** What the owner earned that still counts toward a tier window: earns less their reversals. */
const windowEarned = (ledger: Ledger, row: BalanceRow, months: number) => {
  const entries = entriesOf(ledger, row);

  return entries
    .filter(
      (entry) => entry.kind === 'earn' && monthsLater(entry.createdAt, months) > ledger.clock.now,
    )
    .reduce((sum, entry) => sum + entry.amount - reversedOf(entries, entry), 0);
};

/** The tier thresholds give the owner now; a programme without them keeps the row's. */
export const tierNow = (ledger: Ledger, program: ProgramRow, row: BalanceRow) => {
  if (!tiersByThreshold(program.tiers)) return row.tier;

  const earned = program.tierWindowMonths
    ? windowEarned(ledger, row, program.tierWindowMonths)
    : row.earnedLifetime;

  return tierFor(program.tiers, earned);
};

type NewEntry = Omit<EntryRow, 'id' | 'seq' | 'createdAt' | 'orgId'>;

/** Appends an entry, written now. */
export const addEntry = (ledger: Ledger, orgId: string, fields: NewEntry): EntryRow => {
  ledger.seq += 1;

  const entry = {
    ...fields,
    id: newId(),
    orgId,
    seq: ledger.seq,
    createdAt: new Date(ledger.clock.now),
  };

  ledger.entries.push(entry);

  return entry;
};

/** Publishes `core.loyalty.changed` for the row, as core does after the write commits. */
export const publish = (
  ledger: Ledger,
  row: BalanceRow,
  previousTier: string | null,
  entry: EntryRow | null,
) => {
  ledger.changed.push({
    orgId: row.orgId,
    payload: LoyaltyChanged.parse({
      programId: row.programId,
      ownerType: row.ownerType,
      ownerId: row.ownerId,
      balance: row.balance,
      tier: row.tier,
      previousTier,
      entry,
    }),
  });
};
