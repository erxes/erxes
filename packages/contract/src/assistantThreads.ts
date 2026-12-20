import { ASSISTANT_THREAD_SCOPES } from '@erxes/core-db/assistantEnums';
import { assistantThreads } from '@erxes/core-db/schema';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { CursorQuery, Id, isoDate, QueryBoolean } from './common';

export const AssistantThread = createSelectSchema(assistantThreads, {
  id: Id,
  createdAt: isoDate,
  updatedAt: isoDate,
}).pick({
  id: true,
  title: true,
  actsAs: true,
  plugin: true,
  agentKey: true,
  instance: true,
  pinned: true,
  createdAt: true,
  updatedAt: true,
});

export type AssistantThread = z.infer<typeof AssistantThread>;

/**
 * A page of the member's conversations: only pinned ones, those whose title has every word, those
 * with one AI employee (`actsAs`), or the assistant's own or the AI employees' (`scope`).
 */
export const AssistantThreadsQuery = CursorQuery.extend({
  actsAs: Id.optional(),
  scope: z.enum(ASSISTANT_THREAD_SCOPES).optional(),
  pinned: QueryBoolean.optional(),
  search: z.string().trim().max(100).optional(),
});

export type AssistantThreadsQuery = z.infer<typeof AssistantThreadsQuery>;
