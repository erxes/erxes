import { ASSISTANT_THREAD_SCOPES } from '@erxes/core-db/assistantEnums';
import { assistantThreadMembers, assistantThreads } from '@erxes/core-db/schema';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { AssistantSender } from './assistantParts';
import { CursorQuery, Id, isoDate, QueryBoolean } from './common';

/** A member who wrote in a chat the team shares; no messages when they only started it. */
export const AssistantThreadParticipant = createSelectSchema(assistantThreadMembers, {
  lastMessageAt: isoDate,
})
  .pick({ messageCount: true, lastMessageAt: true })
  .extend(AssistantSender.shape);

export type AssistantThreadParticipant = z.infer<typeof AssistantThreadParticipant>;

export const AssistantThread = createSelectSchema(assistantThreads, {
  id: Id,
  userId: Id,
  createdAt: isoDate,
  updatedAt: isoDate,
})
  .pick({
    id: true,
    userId: true,
    title: true,
    actsAs: true,
    plugin: true,
    agentKey: true,
    instance: true,
    pinned: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({ participants: z.array(AssistantThreadParticipant).default([]) });

export type AssistantThread = z.infer<typeof AssistantThread>;

/**
 * A page of the conversations the member sees, their own and the team's with its AI employees: only
 * pinned ones, those whose title has every word, those with one AI employee (`actsAs`), or the
 * member's own with the assistant or the AI employees' (`scope`).
 */
export const AssistantThreadsQuery = CursorQuery.extend({
  actsAs: Id.optional(),
  scope: z.enum(ASSISTANT_THREAD_SCOPES).optional(),
  pinned: QueryBoolean.optional(),
  search: z.string().trim().max(100).optional(),
});

export type AssistantThreadsQuery = z.infer<typeof AssistantThreadsQuery>;
