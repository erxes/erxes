import { z } from 'zod';
import { Id } from './common';
import { MEMORY_CONTENT_MAX } from './memoryLimits';

// The chat reads these at runtime, so they stay apart from the tables in agentMemory.ts.

export const MemoryKey = z
  .string()
  .trim()
  .regex(/^[a-z0-9][a-z0-9_-]{0,63}$/, 'lower case letters, digits, - and _');

export const MemoryContent = z.string().trim().min(1).max(MEMORY_CONTENT_MAX);

/** What an agent's remember and forget answer: the chat shows it as a row the member can undo. */
export const MemoryNote = z.object({
  ok: z.literal(true),
  /** The fact's id; null when it was forgotten. */
  id: Id.nullable(),
  key: MemoryKey,
  /** What it remembers now; null when it was forgotten. */
  content: MemoryContent.nullable(),
  /** What it remembered under the key before; null when that was nothing. */
  before: MemoryContent.nullable(),
});

export type MemoryNote = z.infer<typeof MemoryNote>;
