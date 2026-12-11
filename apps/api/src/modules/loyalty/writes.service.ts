import {
  earnLeft,
  type LoyaltyAdjustInput,
  type LoyaltyPointsInput,
  type LoyaltyReverseInput,
  type LoyaltySetTierInput,
  monthsLater,
  tiersByThreshold,
} from '@erxes/core-contract';
import { caller, callerUserId, type Db, loyaltyBalances, loyaltyEntries } from '@erxes/core-db';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { fail } from '~/http/errors';
import { oneRow } from '~/lib/rows';
import { recordAudit } from '~/modules/audit/audit.service';
import { balanceOf, checkOwner, lockBalance } from './balances';
import { type EntryRow, publishChanged } from './changes';
import { withNextExpiry } from './expiry';
import { checkCovers, keyedEntry, repeatOf, type Write, writeEntry } from './ledger';
import { checkLive, loyaltySource, programOf, type ProgramRow, usableProgram } from './programRows';

// The writes, each in core's order of checks: the programme (404, SOURCE_NOT_ALLOWED), a repeat
// of the caller's key, the owner (404), an archived programme (409), then the write's own rule.

type PointsInput = z.output<typeof LoyaltyPointsInput>;

const ownerOf = (input: Pick<PointsInput, 'ownerType' | 'ownerId'>) => ({
  ownerType: input.ownerType,
  ownerId: input.ownerId,
});

/** An earn's or a spend's entry, as the caller sent it. */
const pointsEntry = (input: PointsInput) => ({
  reversesId: null,
  source: loyaltySource(caller()),
  dedupeKey: input.dedupeKey,
  targetType: input.targetType ?? null,
  targetId: input.targetId ?? null,
  note: input.note ?? null,
  createdBy: null,
});

/** An earn or a spend: the programme, a repeat, the owner and archived checked, then written. */
const pointsWrite = async (
  tx: Db,
  input: PointsInput,
  kind: 'earn' | 'spend',
  write: (program: ProgramRow) => Pick<Write, 'points' | 'entry' | 'earned'>,
) => {
  const program = await usableProgram(tx, input.programId, 'share');
  const owner = ownerOf(input);
  const amount = kind === 'earn' ? input.points : -input.points;
  const asked = { kind, programId: program.id, ...owner, amount };
  const repeat = await repeatOf(tx, input.dedupeKey, asked);

  if (repeat) return repeat;

  await checkOwner(tx, owner);
  checkLive(program);

  return writeEntry(tx, {
    program,
    owner,
    key: { value: input.dedupeKey, asked },
    ...write(program),
  });
};

/** Points for the owner, expiring `expiryMonths` from now; a threshold tier is checked again. */
export const earn = (tx: Db, input: PointsInput) =>
  pointsWrite(tx, input, 'earn', ({ expiryMonths }) => ({
    points: () => input.points,
    earned: true,
    entry: (now) => ({
      ...pointsEntry(input),
      kind: 'earn',
      expiresAt: expiryMonths ? monthsLater(now, expiryMonths) : null,
    }),
  }));

/** Takes the owner's points: 409 INSUFFICIENT_POINTS under the balance's lock. */
export const spend = (tx: Db, input: PointsInput) =>
  pointsWrite(tx, input, 'spend', () => ({
    points: (row) => {
      checkCovers(row.balance, input.points);

      return -input.points;
    },
    earned: false,
    entry: () => ({ ...pointsEntry(input), kind: 'spend', expiresAt: null }),
  }));

/** The caller's own earn or spend under `key`, or 404 (a reversal's key too). */
const reversible = async (tx: Db, key: string) => {
  const target = await keyedEntry(tx, key);

  if (!target || (target.kind !== 'earn' && target.kind !== 'spend')) {
    throw fail('NOT_FOUND', 'None of your earns or spends has this dedupeKey');
  }

  return target;
};

/** What reversals took back of the entry so far, in points. */
const reversedOf = async (tx: Db, entryId: string) => {
  const [row] = await tx
    .select({
      points: sql<number>`coalesce(sum(abs(${loyaltyEntries.amount})), 0)`.mapWith(Number),
    })
    .from(loyaltyEntries)
    .where(eq(loyaltyEntries.reversesId, entryId));

  return row?.points ?? 0;
};

/** The owner's entries in the entry's programme, in the order they were written. */
const ledgerOf = (tx: Db, entry: EntryRow) =>
  tx
    .select({
      id: loyaltyEntries.id,
      kind: loyaltyEntries.kind,
      amount: loyaltyEntries.amount,
      expiresAt: loyaltyEntries.expiresAt,
      reversesId: loyaltyEntries.reversesId,
      createdAt: loyaltyEntries.createdAt,
    })
    .from(loyaltyEntries)
    .where(
      and(
        eq(loyaltyEntries.programId, entry.programId),
        eq(loyaltyEntries.ownerType, entry.ownerType),
        eq(loyaltyEntries.ownerId, entry.ownerId),
      ),
    )
    .orderBy(asc(loyaltyEntries.createdAt), asc(loyaltyEntries.id));

/**
 * What a reversal of the entry may still take: a spend's points less earlier reversals; an
 * earn's less those and what of it expired (`earnLeft`).
 */
const leftOf = async (tx: Db, entry: EntryRow) =>
  entry.kind === 'earn'
    ? earnLeft(await ledgerOf(tx, entry), entry.id)
    : Math.abs(entry.amount) - (await reversedOf(tx, entry.id));

/**
 * Undoes the caller's own earn or spend, all that is left of it or `points` (409
 * REVERSE_EXCEEDS past it): an earn's points that expired are not taken again. Reversing an earn
 * that was spent can take the balance below zero. It goes through in an archived programme, and
 * in one that no longer names the plugin.
 */
export const reverse = async (tx: Db, input: z.output<typeof LoyaltyReverseInput>) => {
  const target = await reversible(tx, input.reverses);
  // Its own entry: a programme that no longer names the plugin still takes the reversal.
  const program = await programOf(tx, target.programId, 'share');
  const sign = target.kind === 'earn' ? -1 : 1;
  const owner = ownerOf(target);

  const asked = {
    kind: 'reverse' as const,
    programId: target.programId,
    ...owner,
    amount: input.points === undefined ? undefined : sign * input.points,
    reversesId: target.id,
  };

  const repeat = await repeatOf(tx, input.dedupeKey, asked);

  if (repeat) return repeat;

  await checkOwner(tx, owner);

  return writeEntry(tx, {
    program,
    owner,
    key: { value: input.dedupeKey, asked },
    points: async () => {
      const left = await leftOf(tx, target);
      const points = input.points ?? left;

      if (points > left || points === 0) {
        throw fail('REVERSE_EXCEEDS', `Only ${left} points of it are left to reverse`, { left });
      }

      return sign * points;
    },
    earned: target.kind === 'earn',
    entry: () => ({
      kind: 'reverse',
      expiresAt: null,
      reversesId: target.id,
      source: target.source,
      dedupeKey: input.dedupeKey,
      targetType: target.targetType,
      targetId: target.targetId,
      note: input.note ?? null,
      createdBy: null,
    }),
  });
};

/**
 * A member's correction with a reason, in the history and the audit log. Taking never leaves
 * the balance below zero; tiers don't count it.
 */
export const adjust = async (tx: Db, input: z.output<typeof LoyaltyAdjustInput>) => {
  const program = await usableProgram(tx, input.programId, 'share');
  const owner = ownerOf(input);
  const asked = { kind: 'adjust' as const, programId: program.id, ...owner, amount: input.points };
  const repeat = input.dedupeKey ? await repeatOf(tx, input.dedupeKey, asked) : null;

  if (repeat) return repeat;

  await checkOwner(tx, owner);
  checkLive(program);

  return writeEntry(tx, {
    program,
    owner,
    key: input.dedupeKey ? { value: input.dedupeKey, asked } : null,
    points: (row) => {
      if (input.points < 0) checkCovers(row.balance, -input.points);

      return input.points;
    },
    earned: false,
    entry: () => ({
      kind: 'adjust',
      expiresAt: null,
      reversesId: null,
      source: 'core',
      dedupeKey: input.dedupeKey ?? null,
      targetType: null,
      targetId: null,
      note: input.reason,
      createdBy: callerUserId(),
    }),
    afterWrite: (entry) =>
      recordAudit(tx, {
        action: 'loyalty.adjusted',
        targetType: owner.ownerType,
        targetId: owner.ownerId,
        targetLabel: program.name,
        metadata: {
          programId: program.id,
          points: input.points,
          reason: input.reason,
          entryId: entry.id,
        },
      }),
  });
};

/**
 * Sets the owner's tier where the programme's tiers have no thresholds (409 TIER_BY_THRESHOLD);
 * null clears it. It publishes only a change.
 */
export const setTier = async (tx: Db, input: z.output<typeof LoyaltySetTierInput>) => {
  const program = await usableProgram(tx, input.programId, 'share');
  const owner = ownerOf(input);

  await checkOwner(tx, owner);
  checkLive(program);

  if (tiersByThreshold(program.tiers)) {
    throw fail('TIER_BY_THRESHOLD', "This programme's tiers follow the points earned");
  }

  if (input.tier !== null && !program.tiers.some((tier) => tier.key === input.tier)) {
    throw fail('INVALID_INPUT', 'The request is not valid', {
      issues: [{ path: ['tier'], message: "not one of the programme's tiers" }],
    });
  }

  const row = await lockBalance(tx, program, owner);

  if (row.tier === input.tier) return { balance: await withNextExpiry(tx, row) };

  const saved = oneRow(
    await tx
      .update(loyaltyBalances)
      .set({ tier: input.tier })
      .where(balanceOf(program.id, owner))
      .returning(),
  );

  await publishChanged(tx, [{ row: saved, previousTier: row.tier, entry: null }]);

  return { balance: await withNextExpiry(tx, saved) };
};
