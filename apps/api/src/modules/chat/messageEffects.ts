import { CHAT_NOTIFIED_EVENT, ChatNotified } from '@erxes/core-contract';
import { caller, chatBridges, chatMembers, type Db, requestOrgId, users } from '@erxes/core-db';
import { and, eq, inArray, ne } from 'drizzle-orm';
import { publishCoreEvents } from '~/modules/events/events.service';
import { stripUiBlocks } from '~/modules/assistant/ui';
import { enqueueJobs } from '~/modules/jobs/jobs';
import { deliveryFor } from '~/modules/notifications/delivery';
import { notify } from '~/modules/notifications/notifications.service';
import { peopleIn } from './members.service';
import type { SavedMessage } from './messageWrites';
import { CHAT_AGENT_QUEUE, CHAT_BRIDGE_QUEUE, chatLink } from './names';
import { answeringAgents } from './settings.service';
import { announceTyping } from './typing';

interface Conversation {
  id: string;
  kind: 'channel' | 'direct' | 'group';
  name: string | null;
  visibility: 'public' | 'private';
}

type Message = Pick<
  SavedMessage,
  'id' | 'channelId' | 'threadId' | 'userId' | 'body' | 'mentions' | 'author' | 'bridgeId'
>;

const snippet = (body: string) => {
  const plain = body.includes('<a2ui>')
    ? stripUiBlocks(body, ' ').replaceAll(/\s+/g, ' ').trim() || 'Shared an interactive view'
    : body;

  return plain.length > 140 ? `${plain.slice(0, 140)}…` : plain;
};

const writerOf = async (client: Db, message: Message) => {
  if (message.author) return { name: message.author.name, agent: false };

  if (!message.userId) return { name: 'Someone', agent: false };

  const [row] = await client
    .select({ name: users.fullName, email: users.email, kind: users.kind })
    .from(users)
    .where(eq(users.id, message.userId))
    .limit(1);

  return { name: row?.name ?? row?.email ?? 'Someone', agent: row?.kind === 'agent' };
};

/**
 * Tells the plugins whose apps chat (chat:members) who was just notified, so the apps can push
 * it to their phones. Members who turned this kind of notification off hear nothing there either.
 */
const tellApps = async (
  client: Db,
  kind: ChatNotified['kind'],
  channel: Conversation,
  message: Message,
  recipients: string[],
  notificationKind = `core.chat.${kind}`,
) => {
  const rows = await client
    .select({ id: users.id, settings: users.notificationSettings })
    .from(users)
    .where(inArray(users.id, recipients));

  const userIds = rows
    .filter((row) => deliveryFor(row.settings, 'core', notificationKind) !== 'off')
    .map((row) => row.id);

  if (!userIds.length) return;

  await publishCoreEvents(client, {
    type: CHAT_NOTIFIED_EVENT,
    entityType: 'chat.message',
    entityId: message.id,
    dedupeKey: `chat:${message.id}:${kind}:apps:${userIds.join(',')}`,
    payload: ChatNotified.parse({
      kind,
      userIds,
      channelId: channel.id,
      threadId: message.threadId,
      messageId: message.id,
    }),
  });
};

const where = (channel: Conversation) =>
  channel.kind === 'channel' ? `#${channel.name ?? 'channel'}` : 'a direct message';

/** Mentioned people who may read the conversation hear about it, unless they muted it. */
export const notifyMentioned = async (
  client: Db,
  channel: Conversation,
  message: Message,
  ids: string[],
) => {
  const people = new Map((await peopleIn(client, channel.id)).map((row) => [row.userId, row]));

  const outsiders =
    channel.visibility === 'public'
      ? await client
          .select({ id: users.id })
          .from(users)
          .where(and(inArray(users.id, ids), eq(users.kind, 'member'), eq(users.status, 'active')))
      : [];

  const recipients = ids.filter((id) => {
    if (id === message.userId) return false;

    const person = people.get(id);

    if (person) return person.kind === 'member' && person.notify !== 'none';

    return outsiders.some((row) => row.id === id);
  });

  if (!recipients.length) return;

  const { name } = await writerOf(client, message);

  await notify(client, {
    userIds: recipients,
    kind: 'core.chat.mentioned',
    title: `${name} mentioned you in ${where(channel)}`,
    body: snippet(message.body),
    link: chatLink(channel.id, message.threadId),
    entityType: 'chat.message',
    entityId: message.id,
    dedupeKey: `chat:${message.id}:mentioned`,
    data: { channel: channel.name, writer: name },
  });

  await tellApps(client, 'mentioned', channel, message, recipients);
};

/** The other people of a direct or group conversation hear of a new message (collapsed). */
const notifyDirect = async (client: Db, channel: Conversation, message: Message) => {
  const recipients = (await peopleIn(client, channel.id))
    .filter(
      (person) =>
        person.userId !== message.userId &&
        person.kind === 'member' &&
        person.notify === 'all' &&
        !message.mentions.includes(person.userId),
    )
    .map((person) => person.userId);

  if (!recipients.length) return;

  const { name, agent } = await writerOf(client, message);
  const notificationKind = agent ? 'core.chat.agent_reply' : 'core.chat.direct';

  await notify(client, {
    userIds: recipients,
    kind: notificationKind,
    title: `${name} sent you a message`,
    body: snippet(message.body),
    link: chatLink(channel.id, message.threadId),
    entityType: 'chat.channel',
    entityId: channel.id,
    collapseMinutes: 15,
    dedupeKey: `chat:${message.id}:direct`,
    data: { writer: name },
  });

  await tellApps(client, 'direct', channel, message, recipients, notificationKind);
};

/**
 * AI employees answer: those mentioned, and the one in a direct conversation. Only a member's
 * message asks them, never another AI employee's or a bridged app's.
 */
const agentsToAsk = async (client: Db, channel: Conversation, message: Message) => {
  const who = caller();

  if (!message.userId || who.type !== 'user' || who.assistant) return [];

  const inDirect =
    channel.kind === 'direct'
      ? (await peopleIn(client, channel.id))
          .filter((person) => person.kind === 'agent')
          .map((person) => person.userId)
      : [];

  const ids = [...new Set([...message.mentions, ...inDirect])];

  if (!ids.length) return [];

  const agents = await client
    .select({ id: users.id })
    .from(users)
    .innerJoin(
      chatMembers,
      and(eq(chatMembers.channelId, channel.id), eq(chatMembers.userId, users.id)),
    )
    .where(and(inArray(users.id, ids), eq(users.kind, 'agent'), eq(users.status, 'active')))
    .limit(3);

  // Settings › Chat may keep some AI employees out of chat.
  return answeringAgents(
    client,
    agents.map((agent) => agent.id),
  );
};

/** Bridges the message goes out over: active, outbound, not the one it came in by. */
const outboundBridges = (client: Db, message: Message) =>
  client
    .select({ id: chatBridges.id })
    .from(chatBridges)
    .where(
      and(
        eq(chatBridges.channelId, message.channelId),
        ne(chatBridges.status, 'paused'),
        ne(chatBridges.direction, 'inbound'),
        message.bridgeId ? ne(chatBridges.id, message.bridgeId) : undefined,
      ),
    );

/** What a new message sets off: notifications, AI employees' answers, relays to bridged apps. */
export const afterSend = async (client: Db, channel: Conversation, message: Message) => {
  await notifyMentioned(client, channel, message, message.mentions);

  if (channel.kind !== 'channel') await notifyDirect(client, channel, message);

  const orgId = requestOrgId();
  const agents = await agentsToAsk(client, channel, message);
  const bridges = channel.kind === 'channel' ? await outboundBridges(client, message) : [];

  // They show as typing from the moment they are asked, before a worker takes the job.
  await announceTyping(client, message, agents);

  await enqueueJobs(client, [
    ...agents.map((agentId) => ({
      orgId,
      queue: CHAT_AGENT_QUEUE,
      payload: { messageId: message.id, agentId, askerId: caller('user').userId },
      dedupeKey: `${CHAT_AGENT_QUEUE}:${message.id}:${agentId}`,
    })),
    ...bridges.map((bridge) => ({
      orgId,
      queue: CHAT_BRIDGE_QUEUE,
      payload: { messageId: message.id, bridgeId: bridge.id },
      dedupeKey: `${CHAT_BRIDGE_QUEUE}:${message.id}:${bridge.id}`,
    })),
  ]);
};
