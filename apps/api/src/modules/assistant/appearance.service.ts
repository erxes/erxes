import type { AssistantAppearance } from '@erxes/core-contract';
import {
  assistantAppearances,
  assistantThreads,
  caller,
  type Db,
  requestOrgId,
} from '@erxes/core-db';
import { and, eq, isNull, type SQL, sql } from 'drizzle-orm';
import { evictConversations } from '~/modules/agents/host';
import { ASSISTANT_AGENT } from './names';

const DEFAULT_APPEARANCE: AssistantAppearance = {
  body: 'circle',
  color: 'ink',
  expression: 'neutral',
};

export const getAppearance = async (client: Db) => {
  const [row] = await client
    .select()
    .from(assistantAppearances)
    .where(eq(assistantAppearances.userId, caller('user').userId))
    .limit(1);

  return row ?? DEFAULT_APPEARANCE;
};

export const updateAppearance = async (client: Db, appearance: AssistantAppearance) => {
  const [row] = await client
    .insert(assistantAppearances)
    .values({ userId: caller('user').userId, ...appearance })
    .onConflictDoUpdate({
      target: [assistantAppearances.orgId, assistantAppearances.userId],
      set: { ...appearance, updatedAt: sql`now()` },
    })
    .returning();

  if (!row) throw new Error('The assistant appearance was not returned');

  return row;
};

export const memoryOn = async (client: Db, userId: string) => {
  const [row] = await client
    .select({ memory: assistantAppearances.memory })
    .from(assistantAppearances)
    .where(eq(assistantAppearances.userId, userId))
    .limit(1);

  return row?.memory ?? true;
};

export const threadConversations = async (client: Db, where: SQL | undefined) =>
  (await client.select({ id: assistantThreads.id }).from(assistantThreads).where(where)).map(
    ({ id }) => `${ASSISTANT_AGENT}:${id}`,
  );

export const setMemoryOn = async (client: Db, enabled: boolean) => {
  const { userId } = caller('user');

  await client
    .insert(assistantAppearances)
    .values({ userId, memory: enabled })
    .onConflictDoUpdate({
      target: [assistantAppearances.orgId, assistantAppearances.userId],
      set: { memory: enabled, updatedAt: sql`now()` },
    });

  const own = and(eq(assistantThreads.userId, userId), isNull(assistantThreads.actsAs));

  await evictConversations(client, requestOrgId(), await threadConversations(client, own));

  return { enabled };
};
