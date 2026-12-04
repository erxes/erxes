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

/** A page of the member's conversations: only pinned ones, or those whose title has every word. */
export const AssistantThreadsQuery = CursorQuery.extend({
  pinned: QueryBoolean.optional(),
  search: z.string().trim().max(100).optional(),
});
