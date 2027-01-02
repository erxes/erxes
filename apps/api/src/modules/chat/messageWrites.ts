import type { ChatArtifact, ChatExternalAuthor, ChatSection, ChatVoice, Db } from '@erxes/core-db';
import { caller, chatChannels, chatMembers, chatMessages, newId, users } from '@erxes/core-db';
import type { CHAT_MESSAGE_SOURCES } from '@erxes/core-db/enums';
import { and, eq, inArray, sql } from 'drizzle-orm';

/** The conversation's active members and AI employees among the mentioned ids; the rest are dropped. */
export const mentionable = async (client: Db, channelId: string, ids: string[]) => {
  if (!ids.length) return [];

  const people = await client
    .select({ id: users.id })
    .from(chatMembers)
    .innerJoin(users, eq(users.id, chatMembers.userId))
    .where(
      and(
        eq(chatMembers.channelId, channelId),
        inArray(users.id, ids),
        eq(users.status, 'active'),
        inArray(users.kind, ['member', 'agent']),
      ),
    );

  return people.map((person) => person.id);
};

export interface NewMessage {
  channelId: string;
  threadId?: string | null;
  body: string;
  mentions?: string[];
  fileIds?: string[];
  /** The files an AI employee made with its answer. */
  artifacts?: ChatArtifact[];
  /** Parts of erxes pages the writer points to. */
  sections?: ChatSection[];
  /** The message it answers. */
  replyToId?: string | undefined;
  voice?: ChatVoice | undefined;
  /** The AI workflow that posted this message. */
  automation?: { id: string; name: string } | undefined;
  /** The AI employee's reply it is, posted once however many messages it answers. */
  replyId?: string | undefined;
  /** A message from a bridged app: no writer in erxes. */
  bridged?: {
    bridgeId: string;
    source: (typeof CHAT_MESSAGE_SOURCES)[number];
    externalId: string;
    author: ChatExternalAuthor;
  };
}

/**
 * Saves a message and what follows from it in the conversation: the thread's count, the
 * conversation's last activity, closed direct conversations reopened, and the writer's read
 * mark. Answers null when a bridged message or an AI employee's reply is there already.
 */
export const insertMessage = async (client: Db, input: NewMessage) => {
  const userId = input.bridged ? null : caller('user').userId;

  const [message] = await client
    .insert(chatMessages)
    .values({
      id: newId(),
      channelId: input.channelId,
      threadId: input.threadId ?? null,
      userId,
      body: input.body,
      mentions: input.mentions ?? [],
      fileIds: input.fileIds ?? [],
      artifacts: input.artifacts ?? [],
      sections: input.sections ?? [],
      replyToId: input.replyToId,
      voice: input.voice,
      source: input.bridged?.source ?? 'erxes',
      bridgeId: input.bridged?.bridgeId,
      externalId: input.bridged?.externalId ?? input.replyId,
      author: input.bridged?.author,
      automationId: input.automation?.id,
      automationName: input.automation?.name,
    })
    .onConflictDoNothing()
    .returning();

  if (!message) return null;

  if (message.threadId)
    await client
      .update(chatMessages)
      .set({
        replyCount: sql`${chatMessages.replyCount} + 1`,
        lastReplyAt: message.createdAt,
      })
      .where(eq(chatMessages.id, message.threadId));

  await client
    .update(chatChannels)
    .set({ lastMessageAt: message.createdAt })
    .where(eq(chatChannels.id, message.channelId));
  await client
    .update(chatMembers)
    .set({ hidden: false })
    .where(and(eq(chatMembers.channelId, message.channelId), eq(chatMembers.hidden, true)));

  if (userId && !message.threadId)
    await client
      .update(chatMembers)
      .set({ lastReadAt: message.createdAt, markedUnread: false })
      .where(and(eq(chatMembers.channelId, message.channelId), eq(chatMembers.userId, userId)));

  return message;
};

export type SavedMessage = NonNullable<Awaited<ReturnType<typeof insertMessage>>>;

/**
 * Deletes a message: gone, or, while a thread hangs on it, kept as "deleted" so the thread
 * stays readable.
 */
export const dropMessage = async (
  client: Db,
  message: { id: string; threadId: string | null; replyCount: number },
) => {
  if (message.replyCount > 0) {
    await client
      .update(chatMessages)
      .set({
        body: '',
        fileIds: [],
        artifacts: [],
        sections: [],
        mentions: [],
        voice: null,
        deletedAt: new Date(),
        pinnedAt: null,
      })
      .where(eq(chatMessages.id, message.id));

    return;
  }

  await client.delete(chatMessages).where(eq(chatMessages.id, message.id));

  if (message.threadId)
    await client
      .update(chatMessages)
      .set({ replyCount: sql`greatest(${chatMessages.replyCount} - 1, 0)` })
      .where(eq(chatMessages.id, message.threadId));
};
