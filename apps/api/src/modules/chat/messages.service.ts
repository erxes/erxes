import { caller, chatMembers, chatMessages, chatReactions, type Db } from '@erxes/core-db';
import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { containsPattern, keysetPage, wholeList } from '~/lib/keyset';
import { channelFor, joinedChannel } from './channelRows';
import type { ChatInputs } from './inputs';
import { afterSend, notifyMentioned } from './messageEffects';
import { messageById, selectMessages, stillShown } from './messageRows';
import { relayChange } from './bridges/changes';
import { dropMessage, insertMessage, mentionable } from './messageWrites';

type Inputs = ChatInputs<'chatMessages'>;

export const listMessages = async (client: Db, { channelId, ...query }: Inputs['list']) => {
  await channelFor(client, channelId);

  return keysetPage(
    client,
    {
      table: chatMessages,
      id: chatMessages.id,
      createdAt: chatMessages.createdAt,
      scope: and(
        eq(chatMessages.channelId, channelId),
        isNull(chatMessages.threadId),
        stillShown(),
      ),
    },
    undefined,
    query,
    (where, orderBy, limit) =>
      selectMessages(client)
        .where(where)
        .orderBy(...orderBy)
        .limit(limit),
  );
};

/** A message in a conversation the caller may read. */
export const readableMessage = async (client: Db, id: string) => {
  const message = await messageById(client, id);
  const channel = await channelFor(client, message.channelId);

  return { message, channel };
};

export const readThread = async (client: Db, id: string) => {
  const { message } = await readableMessage(client, id);
  const root = message.threadId ? await messageById(client, message.threadId) : message;

  const replies = await selectMessages(client)
    .where(eq(chatMessages.threadId, root.id))
    .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id))
    .limit(1000);

  return { root, replies };
};

export const sendMessage = async (client: Db, input: Inputs['send']) => {
  const channel = await joinedChannel(client, input.channelId);

  if (channel.archivedAt) throw fail('CHANNEL_ARCHIVED', 'The channel is archived');

  if (!input.threadId && !channel.canPost)
    throw fail(
      'POSTING_RESTRICTED',
      'Only the channel’s owners and admins post here; reply in a thread',
    );

  if (input.threadId) {
    const root = await messageById(client, input.threadId);

    if (root.channelId !== channel.id || root.threadId)
      throw fail('NOT_FOUND', 'Thread not found in this conversation');
  }

  if (input.replyToId) {
    const answered = await messageById(client, input.replyToId);

    if (answered.channelId !== channel.id || answered.kind !== 'message' || answered.deletedAt)
      throw fail('NOT_FOUND', 'The message to answer is not in this conversation');
  }

  const message = await insertMessage(client, {
    channelId: channel.id,
    threadId: input.threadId,
    body: input.body,
    mentions: await mentionable(client, channel.id, input.mentions),
    fileIds: input.fileIds,
    sections: input.sections,
    replyToId: input.replyToId,
    voice: input.voice,
  });

  if (!message) throw fail('NOT_FOUND', 'Conversation not found');

  await afterSend(client, channel, message);

  return messageById(client, message.id);
};

const ownMessage = async (client: Db, id: string) => {
  const { message, channel } = await readableMessage(client, id);

  if (message.kind !== 'message' || message.deletedAt) throw fail('NOT_FOUND', 'Message not found');

  return { message, channel };
};

export const editMessage = async (client: Db, input: Inputs['edit']) => {
  const { message, channel } = await ownMessage(client, input.id);

  if (message.userId !== caller('user').userId)
    throw fail('NOT_ALLOWED', 'Only its writer edits a message');

  const mentions = input.mentions
    ? await mentionable(client, channel.id, input.mentions)
    : message.mentions;

  await client
    .update(chatMessages)
    .set({ body: input.body, mentions, editedAt: new Date() })
    .where(eq(chatMessages.id, input.id));
  await relayChange(client, message, 'edit');

  const added = mentions.filter((id) => !message.mentions.includes(id));

  if (added.length) await notifyMentioned(client, channel, { ...message, body: input.body }, added);

  return messageById(client, input.id);
};

export const removeMessage = async (client: Db, id: string) => {
  const { message, channel } = await ownMessage(client, id);

  if (message.userId !== caller('user').userId && !channel.canManage)
    throw fail('NOT_ALLOWED', 'Only its writer or the channel’s admins delete a message');

  // Its copies in other apps are found through its row: relay before it goes.
  await relayChange(client, message, 'delete');
  await dropMessage(client, message);

  return { ok: true as const };
};

export const reactToMessage = async (client: Db, { id, emoji }: Inputs['react']) => {
  const { message } = await ownMessage(client, id);

  await joinedChannel(client, message.channelId);

  const { userId } = caller('user');

  const removed = await client
    .delete(chatReactions)
    .where(
      and(
        eq(chatReactions.messageId, id),
        eq(chatReactions.userId, userId),
        eq(chatReactions.emoji, emoji),
      ),
    )
    .returning({ emoji: chatReactions.emoji });

  if (!removed.length) await client.insert(chatReactions).values({ messageId: id, userId, emoji });

  return messageById(client, id);
};

export const pinMessage = async (client: Db, { id, pinned }: Inputs['pin']) => {
  const { message } = await ownMessage(client, id);

  await joinedChannel(client, message.channelId);
  await client
    .update(chatMessages)
    .set(
      pinned
        ? { pinnedAt: new Date(), pinnedBy: caller('user').userId }
        : { pinnedAt: null, pinnedBy: null },
    )
    .where(eq(chatMessages.id, id));

  return messageById(client, id);
};

export const listPinned = async (client: Db, channelId: string) => {
  await channelFor(client, channelId);

  return {
    data: await wholeList((limit) =>
      selectMessages(client)
        .where(and(eq(chatMessages.channelId, channelId), isNotNull(chatMessages.pinnedAt)))
        .orderBy(desc(chatMessages.pinnedAt))
        .limit(limit),
    ),
  };
};

export const searchMessages = async (
  client: Db,
  { query: words, channelId, ...query }: Inputs['search'],
) => {
  if (channelId) await channelFor(client, channelId);

  const inMine = inArray(
    chatMessages.channelId,
    client
      .select({ id: chatMembers.channelId })
      .from(chatMembers)
      .where(eq(chatMembers.userId, caller('user').userId)),
  );

  return keysetPage(
    client,
    {
      table: chatMessages,
      id: chatMessages.id,
      createdAt: chatMessages.createdAt,
      scope: and(
        channelId ? eq(chatMessages.channelId, channelId) : inMine,
        eq(chatMessages.kind, 'message'),
        isNull(chatMessages.deletedAt),
        stillShown(),
      ),
    },
    ilike(chatMessages.body, containsPattern(words)),
    query,
    (where, orderBy, limit) =>
      selectMessages(client)
        .where(where)
        .orderBy(...orderBy)
        .limit(limit),
  );
};
