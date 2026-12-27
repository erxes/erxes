import { z } from 'zod';
import { Currency } from './money';
import { Id } from './common';

/** The most days one request adds up: a year and a day, so a leap year fits. */
export const DATA_OUTPUT_DAYS_MAX = 366;

const DAY_MS = 86_400_000;

/** What a member filled in for one input: text, a number, yes or no, or a list of ids. */
export const DataOutputParam = z.union([
  z.string().max(500),
  z.number(),
  z.boolean(),
  z.array(Id).max(200),
]);

/**
 * What a plugin's `POST <api.url>/dataOutputs/<key>` takes, sent by another plugin's UI with the
 * member's session token (`pluginJson`): the days to add up, both included, and the member's
 * answers by input key. An input left empty is left out.
 */
export const DataOutputRequest = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    params: z.record(z.string().max(60), DataOutputParam).default({}),
  })
  .refine(({ from, to }) => from <= to, { path: ['to'], error: 'the last day is before the first' })
  .refine(({ from, to }) => (Date.parse(to) - Date.parse(from)) / DAY_MS < DATA_OUTPUT_DAYS_MAX, {
    path: ['to'],
    error: `at most ${DATA_OUTPUT_DAYS_MAX} days`,
  });

export type DataOutputRequest = z.infer<typeof DataOutputRequest>;

/**
 * What it answers: each team member's amount for those days. The asking plugin saves what it
 * needs, so the answer says all a person needs to trust the number.
 */
export const DataOutputAnswer = z.object({
  /**
   * By team member id. A `money` output is in the currency's smallest unit, as core keeps money.
   * Returns count below 0. Someone with nothing is left out.
   */
  amounts: z.record(Id, z.number()),
  /** What belongs to these days but names no team member, for a person to assign. */
  unassigned: z.number(),
  /**
   * The member may not see all of it (their branch, their accounts), so the amounts may be
   * lower than the truth.
   */
  limited: z.boolean(),
  /** A `money` output's currency; null for a `count`. */
  currency: Currency.nullable(),
});

export type DataOutputAnswer = z.infer<typeof DataOutputAnswer>;
