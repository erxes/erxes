import { PERMISSION_LACKING } from '@erxes/core-db/enums';
import { ORPCError, ValidationError } from '@orpc/server';
import { z } from 'zod';

export const Denial = z.object({ permission: z.string(), lacking: z.enum(PERMISSION_LACKING) });

export type Denial = z.infer<typeof Denial>;

const MAX_RESULT_CHARS = 40_000;

export const RESULT_FILES = { source: 'assistant-result', days: 7 };

const OUTLINE_STRING_MAX = 200;

const OUTLINE_VALUES_MAX = 20;

export interface IssuedReference {
  ref: string;
  type: string;
  label: string;
}

/** A JSON answer or tool result, else its text as it is (null when empty). */
export const jsonOf = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return text === '' ? null : text;
  }
};

export const refusal = (code: string, message: string, extra: Record<string, unknown> = {}) => ({
  ok: false as const,
  code,
  message,
  ...extra,
});

export const describeError = (error: unknown) => {
  if (!(error instanceof ORPCError)) throw error;

  const issues = error.cause instanceof ValidationError ? error.cause.issues : undefined;
  const code: unknown = error.code;

  return refusal(typeof code === 'string' ? code : 'ERROR', error.message, {
    status: error.status,
    ...(issues ? { issues } : {}),
    ...Denial.safeParse(error.data).data,
  });
};

export const answered = (result: unknown, issued: IssuedReference[] = []) => ({
  ok: true as const,
  result,
  ...(issued.length ? { references: issued } : {}),
});

/** A call the agent's rules kept back: nothing was done, and nothing failed. */
export const held = (
  code: 'WAITING_FOR_APPROVAL' | 'TEST_ALLOW' | 'TEST_ASK',
  message: string,
) => ({
  ok: true as const,
  result: null,
  held: true as const,
  code,
  message,
});

export type CallAnswer = ReturnType<typeof answered | typeof held | typeof refusal>;

/** What `held` answered, read back from a run's stored results. */
export const Held = z.object({ held: z.literal(true), code: z.string(), message: z.string() });

interface ToolAnswer {
  ok: boolean;
  result?: unknown;
}

export const longResult = (answer: ToolAnswer) => {
  const json = answer.ok ? JSON.stringify(answer.result ?? null) : '';

  return json.length > MAX_RESULT_CHARS ? json : null;
};

export const bounded = <A extends ToolAnswer>(answer: A) => {
  const json = longResult(answer);

  return json === null
    ? answer
    : {
        ...answer,
        truncated: true,
        result: json.slice(0, MAX_RESULT_CHARS),
        note: 'The answer was cut. Ask for less: add filters, a smaller limit, or fewer fields.',
      };
};

const skeleton = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    const records = value.some((item) => typeof item === 'object' && item !== null);
    const shown = records ? 1 : OUTLINE_VALUES_MAX;
    const items = value.slice(0, shown).map((item) => skeleton(item));

    return value.length > shown ? [...items, `… ${value.length - shown} more`] : items;
  }

  if (typeof value === 'string' && value.length > OUTLINE_STRING_MAX) {
    return `${value.slice(0, OUTLINE_STRING_MAX)}…`;
  }

  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, skeleton(item)]));
  }

  return value;
};

export const outlineOf = (value: unknown) => JSON.stringify(skeleton(value), null, 1);
