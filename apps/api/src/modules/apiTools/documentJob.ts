import { z } from 'zod';

export const MAX_COLUMNS = 100;

export const MAX_TOTAL_ROWS = 25_000;

/**
 * What runs in `documents.worker.ts`. Specs and options stay JSON text, so the worker parses them.
 * Node loads the worker's sources as they are in dev and tests: this file, `spreadsheets.ts` and
 * what they import use relative paths with `.ts` and only syntax that strips away.
 */
export const DocumentJob = z.discriminatedUnion('op', [
  z.object({ op: z.literal('writeXlsx'), spec: z.string() }),
  z.object({ op: z.literal('writeCsv'), spec: z.string() }),
  z.object({ op: z.literal('writeDocx'), spec: z.string() }),
  z.object({ op: z.literal('readXlsx'), bytes: z.instanceof(Uint8Array), options: z.string() }),
  z.object({ op: z.literal('parseCsv'), bytes: z.instanceof(Uint8Array), options: z.string() }),
]);

export type DocumentJob = z.infer<typeof DocumentJob>;

export const DocumentAnswer = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('file'),
    bytes: z.instanceof(Uint8Array),
    summary: z.string().optional(),
  }),
  z.object({ kind: z.literal('data'), data: z.record(z.string(), z.unknown()) }),
  z.object({ kind: z.literal('refused'), code: z.string(), message: z.string() }),
]);

export type DocumentAnswer = z.infer<typeof DocumentAnswer>;

/** A refusal thrown inside a job: its code and message go back to the program. */
export class JobRefusal extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export const jsonInput = <Schema extends z.ZodType>(schema: Schema, raw: string) => {
  let value: unknown;

  try {
    value = JSON.parse(raw);
  } catch {
    throw new JobRefusal('INVALID_INPUT', 'Argument is not valid JSON');
  }

  const parsed = schema.safeParse(value);

  if (!parsed.success) throw new JobRefusal('INVALID_INPUT', z.prettifyError(parsed.error));

  return parsed.data;
};
