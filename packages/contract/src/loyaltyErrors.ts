import type { ErrorMap } from '@orpc/contract';
import { z } from 'zod';

/**
 * Loyalty: a spend or a negative adjustment above what the owner may spend (`available`), a
 * reversal above what is left of its entry (`left`), a dedupe key sent again with another
 * request, a plugin the programme doesn't name, an archived programme, and setTier where the
 * tiers follow thresholds.
 */
export const LOYALTY_ERRORS = {
  INSUFFICIENT_POINTS: { status: 409, data: z.object({ available: z.int() }) },
  REVERSE_EXCEEDS: { status: 409, data: z.object({ left: z.int() }) },
  DEDUPE_MISMATCH: { status: 409 },
  SOURCE_NOT_ALLOWED: { status: 403 },
  PROGRAM_ARCHIVED: { status: 409 },
  TIER_BY_THRESHOLD: { status: 409 },
} satisfies ErrorMap;
