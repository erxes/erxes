/** Loyalty's lists, kept with `./enums` (which re-exports them). */

/** Who holds points: customers and companies. */
export const LOYALTY_OWNER_TYPES = ['customer', 'company'] as const;

/**
 * What a ledger entry did, by the sign of its points: `earn` gives (> 0), `spend` takes (< 0),
 * `reverse` undoes part or all of an earn or spend (the opposite sign), `adjust` is a member's
 * correction (≠ 0), `expire` is the daily job taking points past their date (< 0), and `merge`
 * marks an owner merged into this one (0).
 */
export const LOYALTY_ENTRY_KINDS = [
  'earn',
  'spend',
  'reverse',
  'adjust',
  'expire',
  'merge',
] as const;
