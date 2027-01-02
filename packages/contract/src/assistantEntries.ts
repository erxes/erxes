import type {
  ConversationId,
  EntryId,
  EntryRecord,
  SubmissionId,
} from '@earendil-works/pi-durable';
import { ASSISTANT_SUBAGENT_STATUSES, ENTRY_ORDERS } from '@erxes/core-db/assistantEnums';
import { assistantSubagents } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { Id, isoDate } from './common';
import { COMMON_ERRORS } from './errors';

const base = oc.errors(COMMON_ERRORS);

const AssistantEntryId = z.coerce
  .number()
  .int()
  .nonnegative()
  .pipe(z.custom<EntryId>((value) => Number.isSafeInteger(value)));

const AssistantConversationId = z.coerce
  .number()
  .int()
  .positive()
  .pipe(z.custom<ConversationId>((value) => Number.isSafeInteger(value)));

/** A message waiting for the reply being written to read it. */
const AssistantMessageId = z.coerce
  .number()
  .int()
  .positive()
  .pipe(z.custom<SubmissionId>((value) => Number.isSafeInteger(value)));

/** A thread, or with `conversationId` the session of one of its sub-agents. */
export const AssistantWatchQuery = z.object({
  id: Id,
  conversationId: AssistantConversationId.optional(),
});

export const AssistantEntriesQuery = AssistantWatchQuery.extend({
  minEntryId: AssistantEntryId.optional(),
  maxEntryId: AssistantEntryId.optional(),
  order: z.enum(ENTRY_ORDERS).default('descending'),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export type AssistantEntriesQuery = z.infer<typeof AssistantEntriesQuery>;

export const AssistantEntry = z.custom<EntryRecord>(
  (entry) => typeof entry === 'object' && entry !== null && 'id' in entry && 'kind' in entry,
);

/** A temporary sub-agent, whose session `watch` follows by its thread and `conversationId`. */
export const AssistantSubagent = createSelectSchema(assistantSubagents, {
  id: Id,
  createdAt: isoDate,
  updatedAt: isoDate,
}).pick({
  id: true,
  threadId: true,
  actsAs: true,
  conversationId: true,
  title: true,
  status: true,
  createdAt: true,
  updatedAt: true,
});

export type AssistantSubagent = z.infer<typeof AssistantSubagent>;

export const AssistantSubagentsQuery = z.object({
  threadId: Id.optional(),
  status: z.enum(ASSISTANT_SUBAGENT_STATUSES).optional(),
});

export type AssistantSubagentsQuery = z.infer<typeof AssistantSubagentsQuery>;

export const ASSISTANT_SUBAGENTS_MAX = 200;

export const assistantEntriesContract = {
  entries: base
    .route({
      method: 'GET',
      path: '/assistant/threads/{id}/entries',
      summary: 'Read earlier messages',
      description:
        "A page of the conversation's history, for what watch's window no longer holds: entries with ids from minEntryId to maxEntryId, newest first unless order is ascending, up to limit (default 100, at most 200). `more` when entries past the page may match. conversationId reads the session of one of the conversation's sub-agents; 404 when it has none with that id",
    })
    .input(AssistantEntriesQuery)
    .output(z.object({ entries: z.array(AssistantEntry), more: z.boolean() })),
  withdraw: base
    .route({
      method: 'DELETE',
      path: '/assistant/threads/{id}/waiting/{messageId}',
      summary: 'Take back a waiting message',
      description:
        "Takes back a message sent while a reply was being written, before the reply reads it: messageId is its id in the view's docs['pi.inbox'].items. withdrawn is false when it was already read",
    })
    .input(z.object({ id: Id, messageId: AssistantMessageId }))
    .output(z.object({ withdrawn: z.boolean() })),
  subagents: base
    .route({
      method: 'GET',
      path: '/assistant/subagents',
      summary: 'List sub-agents',
      description: `The temporary sub-agents that work, or worked, on tasks delegated in the conversations the signed-in member sees (their own with the assistant, everyone's with the AI employees), the latest first, at most ${ASSISTANT_SUBAGENTS_MAX}. threadId keeps one conversation's, and status one status: working when neither is given. actsAs is the AI employee that delegated, null for the assistant`,
    })
    .input(AssistantSubagentsQuery)
    .output(z.object({ data: z.array(AssistantSubagent).max(ASSISTANT_SUBAGENTS_MAX) })),
};
