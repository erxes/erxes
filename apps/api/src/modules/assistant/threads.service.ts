import type { AssistantThreadsQuery } from '@erxes/core-contract';
import { assistantThreads, caller, type Db, newId } from '@erxes/core-db';
import { and, eq, ilike, isNotNull, isNull, sql } from 'drizzle-orm';
import { notFound } from '~/http/errors';
import { keysetPage } from '~/lib/keyset';
import { matchEveryWord } from '~/lib/search';

/** The member's own chats; an AI employee's work and @mention replies run in none of them. */
export const ownThread = () =>
  and(eq(assistantThreads.userId, caller('user').userId), eq(assistantThreads.background, false));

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
    .where(and(ownThread(), eq(assistantThreads.id, id)))
    .limit(1);

  if (!row) throw notFound('Thread');

  return row;
};

/** The chats with one AI employee, with any of them, or with none; all of them otherwise. */
const heldWith = ({ actsAs, scope }: Pick<AssistantThreadsQuery, 'actsAs' | 'scope'>) => {
  if (actsAs) return eq(assistantThreads.actsAs, actsAs);

  if (scope === 'personal') return isNull(assistantThreads.actsAs);

  return scope === 'employee' ? isNotNull(assistantThreads.actsAs) : undefined;
};

export const listThreads = (client: Db, query: AssistantThreadsQuery) =>
  keysetPage(
    client,
    {
      table: assistantThreads,
      id: assistantThreads.id,
      createdAt: assistantThreads.updatedAt,
      scope: ownThread(),
    },
    and(
      heldWith(query),
      query.pinned === undefined ? undefined : eq(assistantThreads.pinned, query.pinned),
      query.search
        ? matchEveryWord(query.search, (pattern) => ilike(assistantThreads.title, pattern))
        : undefined,
    ),
    query,
    (where, orderBy, limit) =>
      client
        .select()
        .from(assistantThreads)
        .where(where)
        .orderBy(...orderBy)
        .limit(limit),
  );

export const updateThread = async (
  client: Db,
  id: string,
  changes: { title?: string; pinned?: boolean },
) => {
  const [row] = await client
    .update(assistantThreads)
    .set({ ...changes, updatedAt: sql`now()` })
    .where(and(ownThread(), eq(assistantThreads.id, id)))
    .returning();

  if (!row) throw notFound('Thread');

  return row;
};

export const removeThread = async (client: Db, id: string) => {
  const removed = await client
    .delete(assistantThreads)
    .where(and(ownThread(), eq(assistantThreads.id, id)))
    .returning({ id: assistantThreads.id });

  if (!removed.length) throw notFound('Thread');

  return { ok: true as const };
};
