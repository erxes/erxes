import { CHAT_CATEGORIES_MAX } from '@erxes/core-contract';
import { caller, chatCategories, type Db, newId } from '@erxes/core-db';
import { and, asc, count, eq, inArray, sql } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { wholeList } from '~/lib/keyset';
import { oneRow } from '~/lib/rows';
import type { ChatInputs } from './inputs';

type Inputs = ChatInputs<'chatCategories'>;

/** The caller's own categories: nobody else's are ever read or changed. */
const mine = () => eq(chatCategories.userId, caller('user').userId);

export const listCategories = async (client: Db) => ({
  data: await wholeList((limit) =>
    client
      .select()
      .from(chatCategories)
      .where(mine())
      .orderBy(asc(chatCategories.position), asc(chatCategories.createdAt))
      .limit(limit),
  ),
});

/** One of the caller's categories; 404 for anyone else's. */
export const ownCategory = async (client: Db, id: string) => {
  const [row] = await client
    .select()
    .from(chatCategories)
    .where(and(eq(chatCategories.id, id), mine()))
    .limit(1);

  if (!row) throw notFound('Category');

  return row;
};

export const createCategory = async (client: Db, { name }: Inputs['create']) => {
  const [held] = await client
    .select({ n: count(), last: sql<number>`coalesce(max(${chatCategories.position}), -1)` })
    .from(chatCategories)
    .where(mine());

  if ((held?.n ?? 0) >= CHAT_CATEGORIES_MAX)
    throw fail('LIMIT_EXCEEDED', `Keep at most ${CHAT_CATEGORIES_MAX} categories`);

  return oneRow(
    await client
      .insert(chatCategories)
      .values({
        id: newId(),
        userId: caller('user').userId,
        name,
        position: (held?.last ?? -1) + 1,
      })
      .returning(),
  );
};

export const updateCategory = async (client: Db, { id, ...changes }: Inputs['update']) => {
  await ownCategory(client, id);

  return oneRow(
    await client
      .update(chatCategories)
      .set(changes)
      .where(and(eq(chatCategories.id, id), mine()))
      .returning(),
  );
};

/** Puts the caller's categories in the order given; each must be one of theirs, each once. */
export const reorderCategories = async (client: Db, { ids }: Inputs['reorder']) => {
  const { data } = await listCategories(client);
  const own = new Set(data.map((row) => row.id));

  if (
    new Set(ids).size !== ids.length ||
    ids.length !== own.size ||
    ids.some((id) => !own.has(id))
  ) {
    const message = 'Send every one of your categories, each once';

    throw fail('INVALID_INPUT', message, { issues: [{ path: ['ids'], message }] });
  }

  if (ids.length)
    await client
      .update(chatCategories)
      .set({
        position: sql`array_position(${sql.param(ids)}::text[], ${chatCategories.id}) - 1`,
      })
      .where(and(inArray(chatCategories.id, ids), mine()));

  return listCategories(client);
};

/** Its conversations go back to Channels and Direct messages (the key sets them free). */
export const removeCategory = async (client: Db, id: string) => {
  await ownCategory(client, id);
  await client.delete(chatCategories).where(and(eq(chatCategories.id, id), mine()));

  return { ok: true as const };
};
