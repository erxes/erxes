import type { EntryId, EntryRecord } from '@earendil-works/pi-durable';
import { ENTRY_ORDERS } from '@erxes/core-db/assistantEnums';
import { oc } from '@orpc/contract';
import { z } from 'zod';
import { Id } from './common';
import { COMMON_ERRORS } from './errors';

const AssistantEntryId = z.coerce
  .number()
  .int()
  .nonnegative()
  .pipe(z.custom<EntryId>((value) => Number.isSafeInteger(value)));

export const AssistantEntriesQuery = z.object({
  id: Id,
  minEntryId: AssistantEntryId.optional(),
  maxEntryId: AssistantEntryId.optional(),
  order: z.enum(ENTRY_ORDERS).default('descending'),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export type AssistantEntriesQuery = z.infer<typeof AssistantEntriesQuery>;

export const AssistantEntry = z.custom<EntryRecord>(
  (entry) => typeof entry === 'object' && entry !== null && 'id' in entry && 'kind' in entry,
);

export const assistantEntriesContract = {
  entries: oc
    .errors(COMMON_ERRORS)
    .route({
      method: 'GET',
      path: '/assistant/threads/{id}/entries',
      summary: 'Read earlier messages',
      description:
        "A page of the conversation's history, for what watch's window no longer holds: entries with ids from minEntryId to maxEntryId, newest first unless order is ascending, up to limit (default 100, at most 200). `more` when entries past the page may match",
    })
    .input(AssistantEntriesQuery)
    .output(z.object({ entries: z.array(AssistantEntry), more: z.boolean() })),
};
