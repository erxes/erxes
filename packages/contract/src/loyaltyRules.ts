import { LOYALTY_ENTRY_KINDS, LOYALTY_OWNER_TYPES } from '@erxes/core-db/enums';
import type { loyaltyEntries } from '@erxes/core-db/schema';
import { z } from 'zod';

// Loyalty's values and the rules core and the SDK's test double (`@erxes/plugin-sdk/testing`)
// both apply. Nothing here builds on a table (it reads one's type only), so a browser may import
// it.

/** Who holds points: a customer or a company. */
export const LoyaltyOwnerType = z.enum(LOYALTY_OWNER_TYPES);

export type LoyaltyOwnerType = z.infer<typeof LoyaltyOwnerType>;

/** What an entry did: `earn`, `spend`, `reverse`, `adjust`, `expire` or `merge`. */
export const LoyaltyEntryKind = z.enum(LOYALTY_ENTRY_KINDS);

export type LoyaltyEntryKind = z.infer<typeof LoyaltyEntryKind>;

/** The most points one call moves. */
export const LOYALTY_POINTS_MAX = 1_000_000_000;

/** The longest expiry and tier window, in months. */
export const LOYALTY_MONTHS_MAX = 1200;

/** A tier as members send it, lowest first. */
export const LoyaltyTierInput = z.object({
  key: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(100),
  /** The points earned the tier starts at; left out on every tier, members set tiers by hand. */
  minPoints: z.int().min(0).max(LOYALTY_POINTS_MAX).nullable().default(null),
});

export type LoyaltyTierInput = z.input<typeof LoyaltyTierInput>;

type Tier = { key: string; minPoints: number | null };

/** One thing a programme's tiers get wrong, at the input's path. */
export interface LoyaltyProgramIssue {
  path: (string | number)[];
  message: string;
}

/**
 * What is wrong with a programme's tiers and tier window: keys repeat, `minPoints` is on some
 * tiers only or doesn't rise from the lowest up, or a window is set without thresholds. Core
 * checks the input and, on an update, the programme as it would be.
 */
export const loyaltyProgramIssues = (program: {
  tiers?: readonly Tier[];
  tierWindowMonths?: number | null;
}): LoyaltyProgramIssue[] => {
  const tiers = program.tiers ?? [];
  const thresholds = tiers.flatMap((tier) => (tier.minPoints === null ? [] : [tier.minPoints]));
  const issues: LoyaltyProgramIssue[] = [];

  tiers.forEach((tier, index) => {
    if (tiers.findIndex((other) => other.key === tier.key) !== index) {
      issues.push({ path: ['tiers', index, 'key'], message: 'another tier has this key' });
    }
  });

  if (thresholds.length > 0 && thresholds.length < tiers.length) {
    issues.push({ path: ['tiers'], message: 'minPoints goes on every tier or on none' });
  } else if (
    thresholds.some((points, index) => index > 0 && points <= (thresholds[index - 1] ?? 0))
  ) {
    issues.push({ path: ['tiers'], message: 'minPoints rises from the lowest tier up' });
  }

  if (program.tierWindowMonths != null && thresholds.length === 0) {
    issues.push({ path: ['tierWindowMonths'], message: 'a window needs tiers with minPoints' });
  }

  return issues;
};

/** Whether tiers follow the points earned (thresholds), not `setTier`. */
export const tiersByThreshold = (tiers: readonly Tier[]) =>
  tiers.some((tier) => tier.minPoints !== null);

/**
 * The tier a threshold programme gives for `earned` points (earns less their reversals): the
 * highest whose `minPoints` it reaches, else null.
 */
export const tierFor = (tiers: readonly Tier[], earned: number): string | null =>
  tiers.findLast((tier) => tier.minPoints !== null && tier.minPoints <= earned)?.key ?? null;

/**
 * `date` plus whole calendar months, in UTC, on the same day or the month's last (31 January
 * plus one month is 28 February). An earn expires at its time plus `expiryMonths`; an earn stops
 * counting toward a tier window at its time plus `tierWindowMonths`.
 */
export const monthsLater = (date: Date, months: number) => {
  const target = new Date(date);

  target.setUTCDate(1);
  target.setUTCMonth(target.getUTCMonth() + months);

  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();

  target.setUTCDate(Math.min(date.getUTCDate(), lastDay));

  return target;
};

/**
 * What the daily job expires for an owner in a programme, without lots: points are spent
 * soonest-expiring first, so what is due and not yet spent is what earns due now add up to
 * (each less its own reversals) less every debit so far (spends less their reversals, earlier
 * expiries, negative adjustments), and never more than the balance. It never expires more than
 * a lots model would, but may expire later, and never for an earn counted against a debit made
 * before it (points of a manual adjustment spent first, say).
 */
export const pointsToExpire = (sums: { balance: number; earnedDue: number; debits: number }) =>
  Math.max(0, Math.min(sums.balance, sums.earnedDue - sums.debits));

/** An entry as `earnLeft` reads it. */
export type LoyaltyLedgerLine = Pick<
  typeof loyaltyEntries.$inferSelect,
  'id' | 'kind' | 'amount' | 'expiresAt' | 'reversesId' | 'createdAt'
>;

/** An earn as the replay in `earnLeft` holds it: its points less reversals, and what expired. */
interface Held {
  id: string;
  expiresAt: number;
  points: number;
  expired: number;
}

/**
 * An expiry as the daily run took it: the debits so far had the soonest-expiring points of the
 * earns due that had not expired, and the run expired the next of them.
 */
const expireDue = (earns: readonly Held[], debits: number, points: number, at: number) => {
  let unpaid = debits;
  let left = points;

  for (const earn of earns.filter((held) => held.expiresAt <= at)) {
    const open = Math.max(0, earn.points - earn.expired);
    const spent = Math.min(open, Math.max(0, unpaid));
    const taken = Math.min(open - spent, left);

    unpaid -= spent;
    earn.expired += taken;
    left -= taken;
  }
};

/**
 * What a reversal of an earn may still take back: its points less earlier reversals and what
 * expired of them. Expiry has no lots, so the owner's entries in the programme, in the order they
 * were written, are replayed: each `expire` entry took what the formula counts
 * (`pointsToExpire`), the soonest-expiring points due after what the debits so far (spends less
 * their reversals, negative adjustments) and earlier expiries had.
 */
export const earnLeft = (entries: readonly LoyaltyLedgerLine[], earnId: string) => {
  const earns: Held[] = [];
  let debits = 0;

  for (const entry of entries) {
    if (entry.kind === 'earn') {
      const expiresAt = entry.expiresAt?.getTime() ?? Number.POSITIVE_INFINITY;
      const at = earns.findIndex((held) => held.expiresAt > expiresAt);
      const held = { id: entry.id, expiresAt, points: entry.amount, expired: 0 };

      earns.splice(at === -1 ? earns.length : at, 0, held);
    } else if (entry.kind === 'expire') {
      expireDue(earns, debits, -entry.amount, entry.createdAt.getTime());
    } else if (entry.kind === 'reverse' && entry.amount < 0) {
      const reversed = earns.find((held) => held.id === entry.reversesId);

      if (reversed) reversed.points += entry.amount;
    } else if (entry.kind === 'spend' || entry.kind === 'reverse' || entry.amount < 0) {
      debits -= entry.amount;
    }
  }

  const earn = earns.find((held) => held.id === earnId);

  return earn ? Math.max(0, earn.points - earn.expired) : 0;
};
