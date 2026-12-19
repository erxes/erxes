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

/** What the worker posted, or how it ended without an answer. */
export const FromRunner = z.discriminatedUnion('type', [
  z.object({ type: z.literal('message'), message: z.unknown() }),
  z.object({ type: z.literal('aborted') }),
  z.object({ type: z.literal('out-of-memory') }),
  z.object({ type: z.literal('failed') }),
]);

export type FromRunner = z.infer<typeof FromRunner>;

/** The largest file read plus its envelope; a program holds at most 64 MB itself. */
export const MAX_FRAME_BYTES = 64 * 1024 * 1024;

/** The code the API closes with once it has its answer. */
export const ANSWERED = 1000;

/** The code the runner closes with when the worker ended first. */
export const UNANSWERED = 1011;

const BYTES = 'erxes:bytes';

const Bytes = z.strictObject({ [BYTES]: z.string() });

/** JSON that keeps bytes, so a worker's message reads the same from the runner as from a thread. */
export const frameOf = (message: FromRunner) =>
  JSON.stringify(message, (_key, value: unknown) =>
    value instanceof Uint8Array ? { [BYTES]: Buffer.from(value).toString('base64') } : value,
  );

const withBytes = (_key: string, value: unknown) => {
  if (typeof value !== 'object' || value === null || !Object.hasOwn(value, BYTES)) return value;

  const bytes = Bytes.safeParse(value);

  return bytes.success ? new Uint8Array(Buffer.from(bytes.data[BYTES], 'base64')) : value;
};

/** What a frame holds; undefined when it can't be read, so a garbled one ends its job and no process. */
export const jsonOf = (frame: RawData): unknown => {
  try {
    return Buffer.isBuffer(frame) ? JSON.parse(frame.toString(), withBytes) : undefined;
  } catch {
    return undefined;
  }
};
