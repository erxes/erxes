import type { AssistantThreadsQuery } from '@erxes/core-contract';
import { assistantThreads, caller, type Db, newId } from '@erxes/core-db';
import { and, eq, ilike, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { callerCan } from '~/http/access';
import { fail, notFound } from '~/http/errors';
import { keysetPage } from '~/lib/keyset';
import { matchEveryWord } from '~/lib/search';
import { withParticipants } from './threadMembers.service';

export const callersThread = () => eq(assistantThreads.userId, caller('user').userId);

/** Only the thread owner can acknowledge their reply notification. */
export const ownThread = () => and(callersThread(), eq(assistantThreads.background, false));

/** The chats with AI employees, which the team shares: their work and replies run in none. */
export const sharedThread = () =>
  and(isNotNull(assistantThreads.actsAs), eq(assistantThreads.background, false));

/** The chats the member sees: their own with the assistant, and the shared ones. */
const listedThread = () => or(ownThread(), sharedThread());

/** What the member may read: those, and what an AI employee does for them behind their direct chat. */
export const visibleThread = () =>
  or(listedThread(), and(callersThread(), isNotNull(assistantThreads.channelId)));

type NewThread = Pick<
  typeof assistantThreads.$inferInsert,
  'userId' | 'actsAs' | 'plugin' | 'agentKey' | 'instance' | 'title'
>;

export const openThread = async (client: Db, values: NewThread) => {
  const [row] = await client
    .insert(assistantThreads)
    .values({ id: newId(), ...values })
    .returning();

  if (!row) throw new Error('The new thread was not returned');

  return row;
};

export const findThread = async (client: Db, id: string) => {
  const [row] = await client
    .select()
    .from(assistantThreads)
    .where(and(visibleThread(), eq(assistantThreads.id, id)))
    .limit(1);

  if (!row) throw notFound('Thread');

  return row;
};

/** The thread, when the caller may delete it: a shared one is its creator's to delete. */
export const removableThread = async (client: Db, id: string) => {
  const thread = await findThread(client, id);

  if (thread.userId !== caller('user').userId && !callerCan('assistant.manage'))
    throw fail('NOT_ALLOWED', 'Only the member who started this chat can delete it', {
      permission: 'assistant.manage',
    });

  return thread;
};

export const readThread = async (client: Db, id: string) => {
  const thread = await findThread(client, id);
  const [read = thread] = await withParticipants(client, [thread]);

  return read;
};

/** The chats with one AI employee or with any of them, or the member's own; all of them otherwise. */
const heldWith = ({ actsAs, scope }: Pick<AssistantThreadsQuery, 'actsAs' | 'scope'>) => {
  if (actsAs) return eq(assistantThreads.actsAs, actsAs);

  if (scope === 'personal') return and(isNull(assistantThreads.actsAs), callersThread());

  return scope === 'employee' ? isNotNull(assistantThreads.actsAs) : undefined;
};

export const listThreads = (client: Db, query: AssistantThreadsQuery) =>
  keysetPage(
    client,
    {
      table: assistantThreads,
      id: assistantThreads.id,
      createdAt: assistantThreads.updatedAt,
      scope: listedThread(),
    },
    and(
      heldWith(query),
      query.pinned === undefined ? undefined : eq(assistantThreads.pinned, query.pinned),
      query.search
        ? matchEveryWord(query.search, (pattern) => ilike(assistantThreads.title, pattern))
        : undefined,
    ),
    query,
    async (where, orderBy, limit) =>
      withParticipants(
        client,
        await client
          .select()
          .from(assistantThreads)
          .where(where)
          .orderBy(...orderBy)
          .limit(limit),
      ),
  );

export const updateThread = async (
  client: Db,
  id: string,
  changes: { title?: string; pinned?: boolean },
) => {
  const updated = await client
    .update(assistantThreads)
    .set({ ...changes, updatedAt: sql`now()` })
    .where(and(visibleThread(), eq(assistantThreads.id, id)))
    .returning();

  const [row] = await withParticipants(client, updated);

  if (!row) throw notFound('Thread');

  return row;
};

export const removeThread = async (client: Db, id: string) => {
  await client.delete(assistantThreads).where(eq(assistantThreads.id, id));

  return { ok: true as const };
};
