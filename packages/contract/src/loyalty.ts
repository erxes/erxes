import { loyaltyBalances, loyaltyEntries } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { cursorPageOf, CursorQuery, Id, isoDate, listOf } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';
import { LOYALTY_POINTS_MAX, LoyaltyEntryKind, LoyaltyOwnerType } from './loyaltyRules';
import { DedupeKey } from './platform';

const int = () => z.int();

/** One change to a balance, as the ledger keeps it. */
export const LoyaltyEntry = createSelectSchema(loyaltyEntries, {
  id: Id,
  programId: Id,
  ownerId: Id,
  amount: int,
  expiresAt: isoDate,
  reversesId: () => Id,
  createdAt: isoDate,
}).pick({
  id: true,
  programId: true,
  ownerType: true,
  ownerId: true,
  /** `earn`, `spend`, `reverse`, `adjust`, `expire` or `merge`. */
  kind: true,
  /**
   * Signed points: an earn's more than zero, a spend's and an expiry's less, a reversal's the
   * opposite of what it undoes, an adjustment's not zero, a merge's zero.
   */
  amount: true,
  /** An earn's: when its points expire, from the programme's `expiryMonths`; null: never. */
  expiresAt: true,
  /** A reversal's: the earn or spend it undoes. */
  reversesId: true,
  /** The plugin that wrote it, or `core` (members, automations, the daily job, merges). */
  source: true,
  dedupeKey: true,
  /** The record it is for, as its plugin names it; a merge's: the owner merged in. */
  targetType: true,
  targetId: true,
  /** The caller's note; an adjustment's reason. */
  note: true,
  /** The member who adjusted; null for plugins and core. */
  createdBy: true,
  createdAt: true,
});

export type LoyaltyEntry = z.infer<typeof LoyaltyEntry>;

/** An owner's points in one programme; zeros where nothing was written yet. */
export const LoyaltyBalance = createSelectSchema(loyaltyBalances, {
  programId: Id,
  ownerId: Id,
  balance: int,
  earnedLifetime: int,
  lastActivityAt: isoDate,
})
  .pick({
    programId: true,
    ownerType: true,
    ownerId: true,
    /** What may be spent; below zero while later earnings pay off a reversed earn that was spent. */
    balance: true,
    /** Earns less their reversals, all time. */
    earnedLifetime: true,
    /** One of the programme's tier keys; null: none. */
    tier: true,
    /** When the owner last earned, spent, had points reversed or adjusted. */
    lastActivityAt: true,
  })
  .extend({
    /** The next points to expire and when, as the daily job will take them; null: none. */
    nextExpiry: z.object({ points: z.int(), at: isoDate() }).nullable(),
  });

export type LoyaltyBalance = z.infer<typeof LoyaltyBalance>;

/** What a write answers: its entry, and the owner's balance in the programme now. */
export const LoyaltyWrite = z.object({ entry: LoyaltyEntry, balance: LoyaltyBalance });

/** The signed-in customer's points in a programme, as the portal shows them. */
export const CustomerPoints = LoyaltyBalance.extend({
  programName: z.string(),
  /** Money one point is worth, in minor units. */
  pointValue: z.int(),
  /** The tier's name; null: no tier. */
  tierName: z.string().nullable(),
});

export type CustomerPoints = z.infer<typeof CustomerPoints>;

const text = (title: string) => z.string().meta({ title });

const maybeText = (title: string) => z.string().nullable().meta({ title });

/**
 * `core.loyalty.changed`, published after each write commits: the owner's balance and tier in
 * the programme now, the tier before, and the entry written (null for a tier change alone).
 * Plugins hear it only for the programmes that name them, with `loyalty:read`.
 */
export const LoyaltyChanged = z.object({
  programId: text('Programme'),
  ownerType: LoyaltyOwnerType.meta({ title: 'Owner type' }),
  ownerId: text('Owner'),
  balance: z.int().meta({ title: 'Balance' }),
  tier: maybeText('Tier'),
  previousTier: maybeText('Tier before'),
  entry: LoyaltyEntry.nullable(),
});

export type LoyaltyChanged = z.infer<typeof LoyaltyChanged>;

/** The event's record and payload, for `CORE_EVENT_TYPES`. */
export const LOYALTY_CHANGED_DATA = { record: 'Loyalty points', payload: LoyaltyChanged } as const;

const Owner = { ownerType: LoyaltyOwnerType, ownerId: Id };

const TargetType = z.string().trim().min(1).max(100);

const TargetId = z.string().trim().min(1).max(200);

const Note = z.string().trim().min(1).max(500);

const Points = z.int().min(1).max(LOYALTY_POINTS_MAX);

const bothOrNeither = (first: unknown, second: unknown) =>
  (first === undefined) === (second === undefined);

/** What an earn and a spend take. */
export const LoyaltyPointsInput = z
  .object({
    programId: Id,
    ...Owner,
    points: Points,
    /** Unique per caller: the same key again answers what the first call wrote. */
    dedupeKey: DedupeKey,
    /** The caller's record it is for (`order` and its id). */
    targetType: TargetType.optional(),
    targetId: TargetId.optional(),
    note: Note.optional(),
  })
  .refine((input) => bothOrNeither(input.targetType, input.targetId), {
    message: 'targetType and targetId go together',
    path: ['targetId'],
  });

export const LoyaltyReverseInput = z.object({
  /** The `dedupeKey` of the caller's own earn or spend. */
  reverses: DedupeKey,
  dedupeKey: DedupeKey,
  /** A part of it; left out: all that is left of it. */
  points: Points.optional(),
  note: Note.optional(),
});

export const LoyaltyAdjustInput = z.object({
  programId: Id,
  ...Owner,
  /** More than zero gives, less takes. */
  points: z
    .int()
    .min(-LOYALTY_POINTS_MAX)
    .max(LOYALTY_POINTS_MAX)
    .refine((points) => points !== 0, 'not zero'),
  /** Why: in the history and the audit log. */
  reason: Note,
  dedupeKey: DedupeKey.optional(),
});

export const LoyaltySetTierInput = z.object({
  programId: Id,
  ...Owner,
  /** One of the programme's tier keys; null clears it. */
  tier: z.string().trim().min(1).max(64).nullable(),
});

/** Whose entries: an owner's or a record's, in one programme or all, of one kind or all. */
export const LoyaltyEntriesQuery = CursorQuery.extend({
  ownerType: LoyaltyOwnerType.optional(),
  ownerId: Id.optional(),
  targetType: TargetType.optional(),
  targetId: TargetId.optional(),
  programId: Id.optional(),
  kind: LoyaltyEntryKind.optional(),
})
  .refine((query) => bothOrNeither(query.ownerType, query.ownerId), {
    message: 'ownerType and ownerId go together',
    path: ['ownerId'],
  })
  .refine((query) => bothOrNeither(query.targetType, query.targetId), {
    message: 'targetType and targetId go together',
    path: ['targetId'],
  })
  .refine((query) => query.ownerId !== undefined || query.targetId !== undefined, {
    message: 'an owner (ownerType and ownerId) or a record (targetType and targetId)',
    path: ['ownerId'],
  });

const {
  DEDUPE_MISMATCH,
  INSUFFICIENT_POINTS,
  PROGRAM_ARCHIVED,
  REVERSE_EXCEEDS,
  SOURCE_NOT_ALLOWED,
  TIER_BY_THRESHOLD,
} = ERRORS;

const base = oc.errors({
  ...COMMON_ERRORS,
  DEDUPE_MISMATCH,
  INSUFFICIENT_POINTS,
  PROGRAM_ARCHIVED,
  REVERSE_EXCEEDS,
  SOURCE_NOT_ALLOWED,
  TIER_BY_THRESHOLD,
});

const REPEATS =
  'The same `dedupeKey` from the same caller again answers what the first call wrote, with the balance as it is now; the key with another request (kind, programme, owner, points, entry reversed) is 409 DEDUPE_MISMATCH';

const PLUGIN_WRITE =
  'Plugins with loyalty:write, in programmes that name them (403 SOURCE_NOT_ALLOWED); 404 for an unknown programme or an owner the organisation doesn’t have';

/**
 * The points ledger: balances, history and the writes that move them. Points are whole numbers.
 * Every write locks the owner's balance in the programme, writes one entry and changes the
 * balance in one transaction, then publishes `core.loyalty.changed`.
 */
export const loyaltyContract = {
  balance: base
    .route({
      method: 'GET',
      path: '/loyalty/balance',
      summary: 'Get an owner’s points',
      description:
        'One row per live programme the caller may see, or `programId`’s, with zeros where nothing was written: balance, points earned, tier, the next points to expire and when, and last activity. Members: loyalty.view; plugins: loyalty:read, in the programmes that name them (403 SOURCE_NOT_ALLOWED for another `programId`)',
    })
    .input(z.object({ ...Owner, programId: Id.optional() }))
    .output(listOf(LoyaltyBalance)),
  entries: base
    .route({
      method: 'GET',
      path: '/loyalty/entries',
      summary: 'List loyalty entries',
      description:
        'Newest first: an owner’s (merged owners’ entries moved with them) or a record’s (`targetType` and `targetId`), in one programme or every one the caller may see, of one kind or all. Members: loyalty.view; plugins: loyalty:read, in the programmes that name them (403 SOURCE_NOT_ALLOWED for another `programId`)',
    })
    .input(LoyaltyEntriesQuery)
    .output(cursorPageOf(LoyaltyEntry)),
  earn: base
    .route({
      method: 'POST',
      path: '/loyalty/earn',
      successStatus: 201,
      summary: 'Give an owner points',
      description: `The points expire the programme's \`expiryMonths\` after now; a threshold tier is checked again. The daily job expires without lots, soonest-expiring first: never more than lots would, but maybe later, and never for an earn counted against a debit made before it (points of a manual adjustment spent first, say). 409 PROGRAM_ARCHIVED. ${PLUGIN_WRITE}. ${REPEATS}`,
    })
    .input(LoyaltyPointsInput)
    .output(LoyaltyWrite),
  spend: base
    .route({
      method: 'POST',
      path: '/loyalty/spend',
      successStatus: 201,
      summary: 'Spend an owner’s points',
      description: `Takes the points now, soonest-expiring first; the plugin applies its own spend rules first. 409 INSUFFICIENT_POINTS (\`available\`: what may be spent, 0 below zero) when the balance falls short, 409 PROGRAM_ARCHIVED. ${PLUGIN_WRITE}. ${REPEATS}`,
    })
    .input(LoyaltyPointsInput)
    .output(LoyaltyWrite),
  reverse: base
    .route({
      method: 'POST',
      path: '/loyalty/reverse',
      successStatus: 201,
      summary: 'Reverse an earn or a spend',
      description: `Undoes the caller's own earn or spend named by \`reverses\` (its \`dedupeKey\`; 404 when it has none), all that is left of it or \`points\`: 409 REVERSE_EXCEEDS (\`left\`) past what is left. What expired of an earn is not left: the daily job took it (\`left\` 0 when all of it expired). Reversing an earn that was spent can take the balance below zero, and checks a threshold tier again. It goes through in an archived programme, and in one that no longer names the plugin, so its refunds still take points back. Plugins with loyalty:write. ${REPEATS}`,
    })
    .input(LoyaltyReverseInput)
    .output(LoyaltyWrite),
  adjust: base
    .route({
      method: 'POST',
      path: '/loyalty/adjust',
      successStatus: 201,
      summary: 'Correct an owner’s points by hand',
      description: `Gives (more than zero) or takes (less) points with a reason, in the history and the audit log; taking never leaves the balance below zero (409 INSUFFICIENT_POINTS). Tiers don't count it. Members with loyalty.adjust. 409 PROGRAM_ARCHIVED; 404 for an unknown programme or owner. With a \`dedupeKey\`: ${REPEATS}`,
    })
    .input(LoyaltyAdjustInput)
    .output(LoyaltyWrite),
  setTier: base
    .route({
      method: 'POST',
      path: '/loyalty/set-tier',
      summary: 'Set an owner’s tier',
      description:
        'In a programme whose tiers have no thresholds (409 TIER_BY_THRESHOLD otherwise): one of its tier keys (400 INVALID_INPUT otherwise), or null to clear it. Members with loyalty.adjust; plugins with loyalty:write, in programmes that name them (403 SOURCE_NOT_ALLOWED). 409 PROGRAM_ARCHIVED; 404 for an unknown programme or owner',
    })
    .input(LoyaltySetTierInput)
    .output(z.object({ balance: LoyaltyBalance })),
};
