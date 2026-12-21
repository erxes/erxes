import { chatBridgePosts, chatBridges, chatMessages, type Db } from '@erxes/core-db';
import { and, eq, exists, inArray, or } from 'drizzle-orm';

export const threadOf = async (
  tx: Db,
  bridge: { id: string; channelId: string },
  externalId: string | null,
) => {
  if (!externalId) return null;

  const [own] = await tx
    .select({ id: chatMessages.id, threadId: chatMessages.threadId })
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.channelId, bridge.channelId),
        eq(chatMessages.bridgeId, bridge.id),
        eq(chatMessages.externalId, externalId),
      ),
    )
    .limit(1);

  const [root] = own
    ? [own]
    : await tx
        .select({ id: chatMessages.id, threadId: chatMessages.threadId })
        .from(chatBridgePosts)
        .innerJoin(chatMessages, eq(chatMessages.id, chatBridgePosts.messageId))
        .where(
          and(eq(chatBridgePosts.bridgeId, bridge.id), eq(chatBridgePosts.externalId, externalId)),
        )
        .limit(1);

  return root ? (root.threadId ?? root.id) : null;
};

export const holdsThread = (tx: Db, externalIds: string[]) =>
  or(
    exists(
      tx
        .select({ id: chatMessages.id })
        .from(chatMessages)
        .where(
          and(
            eq(chatMessages.channelId, chatBridges.channelId),
            eq(chatMessages.bridgeId, chatBridges.id),
            inArray(chatMessages.externalId, externalIds),
          ),
        ),
    ),
    exists(
      tx
        .select({ id: chatBridgePosts.messageId })
        .from(chatBridgePosts)
        .where(
          and(
            eq(chatBridgePosts.bridgeId, chatBridges.id),
            inArray(chatBridgePosts.externalId, externalIds),
          ),
        ),
    ),
  );

export const externalThreadsOf = async (tx: Db, rootId: string) => {
  const [root] = await tx
    .select({ bridgeId: chatMessages.bridgeId, externalId: chatMessages.externalId })
    .from(chatMessages)
    .where(eq(chatMessages.id, rootId))
    .limit(1);

  const posts = await tx
    .select({ bridgeId: chatBridgePosts.bridgeId, externalId: chatBridgePosts.externalId })
    .from(chatBridgePosts)
    .where(eq(chatBridgePosts.messageId, rootId));

  const threads = new Map<string, string>();

  if (root?.bridgeId && root.externalId) threads.set(root.bridgeId, root.externalId);

  for (const post of posts) threads.set(post.bridgeId, post.externalId);

  return threads;
};
