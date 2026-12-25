import { DATA_OUTPUT_UNITS } from '@erxes/core-db/enums';
import { z } from 'zod';
import { type ActionField, ActionFields } from './automationRuns';
import { EventType } from './platform';

/** The inputs any plugin's UI can draw, without the automation builder. */
const INPUT_TYPES: ReadonlySet<ActionField['type']> = new Set([
  'text',
  'number',
  'boolean',
  'date',
  'select',
  'members',
  'plugin_record',
]);

/**
 * A number per team member a plugin works out for other plugins: a mechanic's labour, a seller's
 * sales, what an employee owes. Another plugin's UI lists them from `plugins.list`, asks the
 * member for the `fields`, and calls `POST <api.url>/dataOutputs/<key>` with the member's own
 * session token (`DataOutputRequest`, `DataOutputAnswer`), so the member sees there what they
 * may see here. The plugin that asks keeps the numbers and how they were asked for: renaming a
 * `key`, here or in `fields`, breaks what it saved.
 */
export const PluginDataOutput = z.object({
  /** `mechanicLabor`: the last part of its address. */
  key: z.string().regex(/^[a-z][A-Za-z0-9]{0,59}$/, 'letters and digits, starting in lower case'),
  /** English; the manifest's `translations` give it in other languages. */
  label: z.string().trim().min(1).max(100),
  /** Which rows count and on which day, in one or two sentences. */
  description: z.string().trim().max(300).optional(),
  unit: z.enum(DATA_OUTPUT_UNITS),
  /** One of the manifest's `permissions`: the plugin refuses a member without it. */
  permission: EventType,
  /** What to ask besides the days. A `plugin_record`'s choices come from the plugin's own API. */
  fields: ActionFields.refine(
    (fields) => fields.every((field) => INPUT_TYPES.has(field.type)),
    `inputs are ${[...INPUT_TYPES].join(', ')}`,
  ).default([]),
});

export type PluginDataOutput = z.infer<typeof PluginDataOutput>;

export const PluginDataOutputs = z
  .array(PluginDataOutput)
  .max(50)
  .refine((outputs) => new Set(outputs.map(({ key }) => key)).size === outputs.length, {
    error: 'two data outputs have the same key',
  });
