import { ROOT_CONVERSATION_ID, type ConversationId } from '@earendil-works/pi-durable';
import {
  ASSISTANT_SUBAGENTS_MAX,
  type AssistantSubagentsQuery,
} from '@erxes/core-contract/assistantEntries';
import { assistantSubagents, assistantThreads, type Db, newId, withOrg } from '@erxes/core-db';
import { and, eq, getTableColumns, sql } from 'drizzle-orm';
import { notFound } from '~/http/errors';
import { newestFirst } from '~/lib/keyset';
import { logger } from '~/logger';
import type { SubagentObserver } from '~/modules/agents/subagent';
import { visibleThread } from './threads.service';

const log = logger.child({ component: 'assistant' });

/** Keeps the row of each sub-agent a thread starts; a failure to write one never stops its work. */
export const trackSubagents = (
  orgId: string,
  thread: { id: string; userId: string; actsAs: string | null },
): SubagentObserver => {
  const write = (conversationId: ConversationId, change: (tx: Db) => Promise<unknown>) =>
    withOrg(orgId, change).catch((error: unknown) => {
      log.warn(
        { err: error, threadId: thread.id, conversationId },
        'assistant: could not record a sub-agent',
      );
    });

  return {
    onStart: async ({ conversationId, title }) => {
      await write(conversationId, (tx) =>
        tx
          .insert(assistantSubagents)
          .values({
            id: newId(),
            userId: thread.userId,
            actsAs: thread.actsAs,
            threadId: thread.id,
            conversationId,
            title,
          })
          .onConflictDoUpdate({
            target: [
              assistantSubagents.orgId,
              assistantSubagents.threadId,
              assistantSubagents.conversationId,
            ],
            set: { status: 'working', title, updatedAt: sql`now()` },
          }),
      );
    },
    onFinish: async ({ conversationId, status }) => {
      await write(conversationId, (tx) =>
        tx
          .update(assistantSubagents)
          .set({ status, updatedAt: sql`now()` })
          .where(
            and(
              eq(assistantSubagents.threadId, thread.id),
              eq(assistantSubagents.conversationId, conversationId),
            ),
          ),
      );
    },
  };
};

/** The sub-agents of the chats the member sees: one chat's, or the working ones of them all. */
export const listSubagents = async (
  client: Db,
  { threadId, status = threadId ? undefined : 'working' }: AssistantSubagentsQuery,
) => ({
  data: await client
    .select(getTableColumns(assistantSubagents))
    .from(assistantSubagents)
    .innerJoin(assistantThreads, eq(assistantThreads.id, assistantSubagents.threadId))
    .where(
      and(
        visibleThread(),
        threadId ? eq(assistantSubagents.threadId, threadId) : undefined,
        status ? eq(assistantSubagents.status, status) : undefined,
      ),
    )
    .orderBy(...newestFirst(assistantSubagents.updatedAt, assistantSubagents.id))
    .limit(ASSISTANT_SUBAGENTS_MAX),
});

/** The conversation to read: the thread's own, or a sub-agent's the caller's thread has. */
export const conversationIn = async (
  client: Db,
  threadId: string,
  conversationId: ConversationId = ROOT_CONVERSATION_ID,
) => {
  if (conversationId === ROOT_CONVERSATION_ID) return conversationId;

  const [found] = await client
    .select({ id: assistantSubagents.id })
    .from(assistantSubagents)
    .where(
      and(
        eq(assistantSubagents.threadId, threadId),
        eq(assistantSubagents.conversationId, conversationId),
      ),
    )
    .limit(1);

  if (!found) throw notFound('Sub-agent');

  return conversationId;
};

/** The thread was stopped: its sub-agents stop with it. */
export const stopSubagents = (client: Db, threadId: string) =>
  client
    .update(assistantSubagents)
    .set({ status: 'failed', updatedAt: sql`now()` })
    .where(
      and(eq(assistantSubagents.threadId, threadId), eq(assistantSubagents.status, 'working')),
    );
