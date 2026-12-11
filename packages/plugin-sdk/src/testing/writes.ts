import {
  earnLeft,
  type LoyaltyAdjustInput,
  type LoyaltyOwnerType,
  type LoyaltyPointsInput,
  type LoyaltyReverseInput,
  type LoyaltySetTierInput,
  monthsLater,
  tiersByThreshold,
} from '@erxes/core-contract';
import type { z } from 'zod';
import {
  addEntry,
  balanceOut,
  checkLive,
  checkOwner,
  type DoubleContext,
  entriesOf,
  type EntryRow,
  fail,
  invalid,
  type Ledger,
  lockBalance,
  peekBalance,
  programOf,
  publish,
  reversedOf,
  sourceOf,
  tierNow,
  usableProgram,
} from './ledger';

// The writes, as core makes them: checks in core's order, one entry, the balance changed with
// it, then `core.loyalty.changed`. A repeat of a dedupe key answers what was written.

type PointsInput = z.output<typeof LoyaltyPointsInput>;

/** What a repeat must match of the entry its key wrote. */
interface Asked {
  kind: EntryRow['kind'];
  programId: string;
  ownerType: LoyaltyOwnerType;
  ownerId: string;
  amount?: number;
  reversesId?: string;
}

/** The entry the caller wrote with `dedupeKey` before, if any. */
const keyed = (ledger: Ledger, context: DoubleContext, dedupeKey: string) =>
  ledger.entries.find(
    (entry) =>
      entry.orgId === context.orgId &&
      entry.source === sourceOf(context.caller) &&
      entry.dedupeKey === dedupeKey,
  );

/** What the first call wrote, with the balance now; 409 DEDUPE_MISMATCH for another request. */
const repeatOf = (ledger: Ledger, context: DoubleContext, dedupeKey: string, request: Asked) => {
  const stored = keyed(ledger, context, dedupeKey);

  if (!stored) return null;

  const same =
    stored.kind === request.kind &&
    stored.programId === request.programId &&
    stored.ownerType === request.ownerType &&
    stored.ownerId === request.ownerId &&
    (request.amount === undefined || stored.amount === request.amount) &&
    (request.reversesId === undefined || stored.reversesId === request.reversesId);

  if (!same) throw fail('DEDUPE_MISMATCH', 'This dedupeKey was sent before with another request');

  // The caller's own entry: each write checked who may use its programme before it asked.
  const program = programOf(ledger, context, stored.programId);

  return {
    entry: stored,
    balance: balanceOut(ledger, peekBalance(ledger, program, stored.ownerType, stored.ownerId)),
  };
};

/** An earn or spend's entry fields. */
const pointsEntry = (context: DoubleContext, input: PointsInput) => ({
  programId: input.programId,
  ownerType: input.ownerType,
  ownerId: input.ownerId,
  reversesId: null,
  source: sourceOf(context.caller),
  dedupeKey: input.dedupeKey,
  targetType: input.targetType ?? null,
  targetId: input.targetId ?? null,
  note: input.note ?? null,
  createdBy: null,
});

export const earn = (ledger: Ledger, context: DoubleContext, input: PointsInput) => {
  const program = usableProgram(ledger, context, input.programId);
  const request = { ...input, kind: 'earn' as const, amount: input.points };
  const repeat = repeatOf(ledger, context, input.dedupeKey, request);

  if (repeat) return repeat;

  checkOwner(ledger, context.orgId, input.ownerType, input.ownerId);
  checkLive(program);

  const now = ledger.clock.now;
  const row = lockBalance(ledger, program, input.ownerType, input.ownerId);
  const previousTier = row.tier;

  const entry = addEntry(ledger, context.orgId, {
    ...pointsEntry(context, input),
    kind: 'earn',
    amount: input.points,
    expiresAt: program.expiryMonths ? monthsLater(now, program.expiryMonths) : null,
  });

  row.balance += input.points;
  row.earnedLifetime += input.points;
  row.lastActivityAt = new Date(now);
  row.tier = tierNow(ledger, program, row);
  publish(ledger, row, previousTier, entry);

  return { entry, balance: balanceOut(ledger, row) };
};

/** 409 INSUFFICIENT_POINTS unless the balance covers `points`; below zero nothing may go. */
const checkCovers = (balance: number, points: number) => {
  const available = Math.max(0, balance);

  if (points > available) {
    throw fail('INSUFFICIENT_POINTS', `Only ${available} points can be spent`, { available });
  }
};

export const spend = (ledger: Ledger, context: DoubleContext, input: PointsInput) => {
  const program = usableProgram(ledger, context, input.programId);
  const request = { ...input, kind: 'spend' as const, amount: -input.points };
  const repeat = repeatOf(ledger, context, input.dedupeKey, request);

  if (repeat) return repeat;

  checkOwner(ledger, context.orgId, input.ownerType, input.ownerId);
  checkLive(program);
  checkCovers(peekBalance(ledger, program, input.ownerType, input.ownerId).balance, input.points);

  const row = lockBalance(ledger, program, input.ownerType, input.ownerId);

  const entry = addEntry(ledger, context.orgId, {
    ...pointsEntry(context, input),
    kind: 'spend',
    amount: -input.points,
    expiresAt: null,
  });

  row.balance -= input.points;
  row.lastActivityAt = new Date(ledger.clock.now);
  publish(ledger, row, row.tier, entry);

  return { entry, balance: balanceOut(ledger, row) };
};

/** The caller's own earn or spend under `dedupeKey`, or 404. */
const reversible = (ledger: Ledger, context: DoubleContext, dedupeKey: string) => {
  const target = keyed(ledger, context, dedupeKey);

  if (!target || (target.kind !== 'earn' && target.kind !== 'spend')) {
    throw fail('NOT_FOUND', 'None of your earns or spends has this dedupeKey');
  }

  return target;
};

export const reverse = (
  ledger: Ledger,
  context: DoubleContext,
  input: z.output<typeof LoyaltyReverseInput>,
) => {
  const target = reversible(ledger, context, input.reverses);
  // Its own entry: a programme that no longer names the plugin still takes the reversal.
  const program = programOf(ledger, context, target.programId);
  const sign = target.kind === 'earn' ? -1 : 1;

  const repeat = repeatOf(ledger, context, input.dedupeKey, {
    ...target,
    kind: 'reverse',
    amount: input.points === undefined ? undefined : sign * input.points,
    reversesId: target.id,
  });

  if (repeat) return repeat;

  checkOwner(ledger, context.orgId, target.ownerType, target.ownerId);

  // An earn's points that expired are not taken again.
  const left =
    target.kind === 'earn'
      ? earnLeft(entriesOf(ledger, target), target.id)
      : Math.abs(target.amount) - reversedOf(ledger.entries, target);

  const points = input.points ?? left;

  if (points > left || points === 0) {
    throw fail('REVERSE_EXCEEDS', `Only ${left} points of it are left to reverse`, { left });
  }

  const row = lockBalance(ledger, program, target.ownerType, target.ownerId);
  const previousTier = row.tier;

  const entry = addEntry(ledger, context.orgId, {
    programId: target.programId,
    ownerType: target.ownerType,
    ownerId: target.ownerId,
    kind: 'reverse',
    amount: sign * points,
    expiresAt: null,
    reversesId: target.id,
    source: target.source,
    dedupeKey: input.dedupeKey,
    targetType: target.targetType,
    targetId: target.targetId,
    note: input.note ?? null,
    createdBy: null,
  });

  row.balance += sign * points;
  row.lastActivityAt = new Date(ledger.clock.now);

  if (target.kind === 'earn') {
    row.earnedLifetime -= points;
    row.tier = tierNow(ledger, program, row);
  }

  publish(ledger, row, previousTier, entry);

  return { entry, balance: balanceOut(ledger, row) };
};

export const adjust = (
  ledger: Ledger,
  context: DoubleContext,
  input: z.output<typeof LoyaltyAdjustInput>,
) => {
  const program = usableProgram(ledger, context, input.programId);
  const request = { ...input, kind: 'adjust' as const, amount: input.points };
  const repeat = input.dedupeKey && repeatOf(ledger, context, input.dedupeKey, request);

  if (repeat) return repeat;

  checkOwner(ledger, context.orgId, input.ownerType, input.ownerId);
  checkLive(program);

  if (input.points < 0) {
    checkCovers(
      peekBalance(ledger, program, input.ownerType, input.ownerId).balance,
      -input.points,
    );
  }

  const row = lockBalance(ledger, program, input.ownerType, input.ownerId);

  const entry = addEntry(ledger, context.orgId, {
    programId: program.id,
    ownerType: input.ownerType,
    ownerId: input.ownerId,
    kind: 'adjust',
    amount: input.points,
    expiresAt: null,
    reversesId: null,
    source: 'core',
    dedupeKey: input.dedupeKey ?? null,
    targetType: null,
    targetId: null,
    note: input.reason,
    createdBy: context.caller.type === 'member' ? context.caller.userId : null,
  });

  row.balance += input.points;
  row.lastActivityAt = new Date(ledger.clock.now);
  publish(ledger, row, row.tier, entry);

  return { entry, balance: balanceOut(ledger, row) };
};

export const setTier = (
  ledger: Ledger,
  context: DoubleContext,
  input: z.output<typeof LoyaltySetTierInput>,
) => {
  const program = usableProgram(ledger, context, input.programId);

  checkOwner(ledger, context.orgId, input.ownerType, input.ownerId);
  checkLive(program);

  if (tiersByThreshold(program.tiers)) {
    throw fail('TIER_BY_THRESHOLD', "This programme's tiers follow the points earned");
  }

  if (input.tier !== null && !program.tiers.some((tier) => tier.key === input.tier)) {
    throw invalid(['tier'], "not one of the programme's tiers");
  }

  const row = lockBalance(ledger, program, input.ownerType, input.ownerId);
  const previousTier = row.tier;

  row.tier = input.tier;

  if (previousTier !== row.tier) publish(ledger, row, previousTier, null);

  return { balance: balanceOut(ledger, row) };
};
