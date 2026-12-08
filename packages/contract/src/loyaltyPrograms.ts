import { loyaltyPrograms } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';
import { Id, isoDate, listOf, QueryBoolean } from './common';
import { COMMON_ERRORS } from './errors';
import {
  LOYALTY_MONTHS_MAX,
  LoyaltyTierInput,
  loyaltyProgramIssues,
  type LoyaltyProgramIssue,
} from './loyaltyRules';
import { PluginName } from './values';

/** One of a programme's tiers, lowest first. */
export const LoyaltyTier = z.object({
  /** What balances and `loyalty.setTier` name it by. */
  key: z.string(),
  name: z.string(),
  /** The points earned it starts at; null on every tier when members and plugins set tiers. */
  minPoints: z.int().nullable(),
});

const int = () => z.int();

export const LoyaltyProgram = createSelectSchema(loyaltyPrograms, {
  id: Id,
  pointValue: int,
  plugins: () => z.array(z.string()),
  expiryMonths: int,
  tiers: z.array(LoyaltyTier),
  tierWindowMonths: int,
  archivedAt: isoDate,
  createdAt: isoDate,
  updatedAt: isoDate,
}).pick({
  id: true,
  name: true,
  /** Money one point is worth, in minor units of the organisation's currency (100 = ₮1). */
  pointValue: true,
  /**
   * The plugins that may use it: earn, spend, reverse, set tiers and read it. One taken off
   * still reverses its own earns and spends there.
   */
  plugins: true,
  /** Months an earn's points last; null: they never expire. */
  expiryMonths: true,
  /** Lowest first, with `minPoints` on every tier (thresholds) or on none (`loyalty.setTier`). */
  tiers: true,
  /** Thresholds count the points earned in the last this many months; null: all time. */
  tierWindowMonths: true,
  /** Archived: no earn, spend, adjust or setTier; reversals still go through. */
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
});

export type LoyaltyProgram = z.infer<typeof LoyaltyProgram>;

const months = () => z.int().min(1).max(LOYALTY_MONTHS_MAX);

/** A programme's settings as members send them. */
const LoyaltyProgramFields = createUpdateSchema(loyaltyPrograms, {
  name: (name) => name.trim().min(1).max(100),
  pointValue: () => z.int().min(1).max(1_000_000_000),
  plugins: () =>
    z
      .array(PluginName)
      .max(50)
      .refine((names) => new Set(names).size === names.length, 'each plugin once'),
  expiryMonths: months,
  tiers: () => z.array(LoyaltyTierInput).max(50),
  tierWindowMonths: months,
}).pick({
  name: true,
  pointValue: true,
  plugins: true,
  expiryMonths: true,
  tiers: true,
  tierWindowMonths: true,
});

const addIssues = (issues: LoyaltyProgramIssue[], context: z.RefinementCtx) => {
  for (const issue of issues) context.addIssue({ code: 'custom', ...issue });
};

/** An update's tiers, when it sends some; core checks the programme as it would be too. */
const updateIssues = (
  program: { tiers?: z.output<typeof LoyaltyTierInput>[]; tierWindowMonths?: number | null },
  context: z.RefinementCtx,
) => {
  if (program.tiers) addIssues(loyaltyProgramIssues(program), context);
};

const base = oc.errors(COMMON_ERRORS);

const PROGRAM_RULES =
  'Tier keys are unique, and `minPoints` is on every tier, rising from the lowest, or on none; a `tierWindowMonths` needs thresholds (400 INVALID_INPUT, also when an update would leave the programme so)';

/**
 * Loyalty programmes: what a point is worth, the plugins that may use it, when points expire,
 * and tiers. Members with loyalty.manage set them up; a plugin lists the ones that name it.
 */
export const loyaltyProgramsContract = {
  list: base
    .route({
      method: 'GET',
      path: '/loyalty/programs',
      summary: 'List loyalty programmes',
      description:
        'Oldest first, archived ones only with `includeArchived` (members: loyalty.view). A plugin (loyalty:read) sees the programmes whose `plugins` name it',
    })
    .input(z.object({ includeArchived: QueryBoolean.optional() }))
    .output(listOf(LoyaltyProgram)),
  create: base
    .route({
      method: 'POST',
      path: '/loyalty/programs',
      successStatus: 201,
      summary: 'Add a loyalty programme',
      description: `Members with loyalty.manage. ${PROGRAM_RULES}`,
    })
    .input(
      LoyaltyProgramFields.required({ name: true, pointValue: true }).superRefine(
        (program, context) => addIssues(loyaltyProgramIssues(program), context),
      ),
    )
    .output(LoyaltyProgram),
  update: base
    .route({
      method: 'PATCH',
      path: '/loyalty/programs/{id}',
      summary: 'Change a loyalty programme',
      description: `Changes the fields sent (members: loyalty.manage). New tiers or a new window recheck the tiers of the programme's owners (as a job when there are many); a new \`expiryMonths\` applies to later earns only. ${PROGRAM_RULES}`,
    })
    .input(LoyaltyProgramFields.extend({ id: Id }).superRefine(updateIssues))
    .output(LoyaltyProgram),
  archive: base
    .route({
      method: 'POST',
      path: '/loyalty/programs/{id}/archive',
      summary: 'Archive a loyalty programme',
      description:
        'It takes no new earn, spend, adjust or setTier (409 PROGRAM_ARCHIVED there); reversals still go through, points still expire and its history stays (members: loyalty.manage). Archiving it again changes nothing',
    })
    .input(z.object({ id: Id }))
    .output(LoyaltyProgram),
};
