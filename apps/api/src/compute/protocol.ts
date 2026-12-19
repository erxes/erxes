import type { RawData } from 'ws';
import { z } from 'zod';

/**
 * One job is one WebSocket the API opens to `/jobs/<worker>`. The runner never dials out, so it
 * needs no address, token or route to the API: what a program asks for comes back on this
 * socket, and the API answers it as the member the program runs for.
 *
 * API → runner: the job (`Job`, v8-serialized, for its bytes), then each reply as JSON.
 * Runner → API: `FromRunner`, as `frameOf` writes it: the API trusts nothing that arrives here.
 */
export const JOBS_PATH = '/jobs/';

export const Job = z.object({ data: z.unknown(), heapMb: z.int().min(1).max(512) });

/**
 * What the runner sends. JSON has no bytes, so in `message` each `Uint8Array` is
 * `{ [bytes]: base64 }` under a key made for that one frame: nothing a program returns can look
 * like it.
 */
const Frame = z.discriminatedUnion('type', [
  z.object({ type: z.literal('message'), bytes: z.string().min(1), message: z.unknown() }),
  z.object({ type: z.literal('aborted') }),
  z.object({ type: z.literal('out-of-memory') }),
  z.object({ type: z.literal('failed') }),
]);

type Frame = z.infer<typeof Frame>;

/** What the worker posted, or how it ended without an answer. */
export type FromRunner =
  | { type: 'message'; message: unknown }
  | Exclude<Frame, { type: 'message' }>;

/** The largest file read plus its envelope; a program holds at most 64 MB itself. */
export const MAX_FRAME_BYTES = 64 * 1024 * 1024;

/** The code the API closes with once it has its answer. */
export const ANSWERED = 1000;

/** The code the runner closes with when the worker ended first. */
export const UNANSWERED = 1011;

/** A frame's JSON; undefined when it isn't any, so a garbled frame ends its job and no process. */
export const jsonOf = (frame: RawData): unknown => {
  try {
    return Buffer.isBuffer(frame) ? JSON.parse(frame.toString()) : undefined;
  } catch {
    return undefined;
  }
};

/** What the runner sends, so a worker's message reads the same from it as from a thread. */
export const frameOf = (from: FromRunner) => {
  if (from.type !== 'message') return JSON.stringify(from);

  const bytes = crypto.randomUUID();

  return JSON.stringify({ type: from.type, bytes, message: from.message }, (_key, value: unknown) =>
    value instanceof Uint8Array ? { [bytes]: Buffer.from(value).toString('base64') } : value,
  );
};

const withBytes = (value: unknown, bytes: string): unknown => {
  if (Array.isArray(value)) return value.map((item) => withBytes(item, bytes));

  if (typeof value !== 'object' || value === null) return value;

  const entries = Object.entries(value);
  const [[key, only] = []] = entries;

  return entries.length === 1 && key === bytes && typeof only === 'string'
    ? new Uint8Array(Buffer.from(only, 'base64'))
    : Object.fromEntries(entries.map(([name, item]) => [name, withBytes(item, bytes)]));
};

/** What the API reads from a frame; undefined when the runner sent something else. */
export const fromRunner = (frame: RawData): FromRunner | undefined => {
  const { data } = Frame.safeParse(jsonOf(frame));

  if (data?.type !== 'message') return data;

  return { type: data.type, message: withBytes(data.message, data.bytes) };
};
