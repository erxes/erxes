import { LOYALTY_ENTRY_KINDS, LOYALTY_OWNER_TYPES } from '@erxes/core-db/enums';
import { z } from 'zod';

// Loyalty's values and the rules core and the SDK's test double (`@erxes/plugin-sdk/testing`)
// both apply. Nothing here builds on a table, so a browser may import it.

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
 * expiries, negative adjustments), and never more than the balance.
 */
export const pointsToExpire = (sums: { balance: number; earnedDue: number; debits: number }) =>
  Math.max(0, Math.min(sums.balance, sums.earnedDue - sums.debits));
