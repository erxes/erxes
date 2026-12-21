import { caller, chatBridges, type Db, requestOrgId, users } from '@erxes/core-db';
import { and, eq, inArray, ne } from 'drizzle-orm';
import { enqueueJobs } from '~/modules/jobs/jobs';
import { notify } from '~/modules/notifications/notifications.service';
import { isMemberIn, peopleIn } from './members.service';
import type { SavedMessage } from './messageWrites';
import { CHAT_AGENT_QUEUE, CHAT_BRIDGE_QUEUE, chatLink } from './names';
import { answeringAgents } from './settings.service';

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

const snippet = (body: string) => (body.length > 140 ? `${body.slice(0, 140)}…` : body);

const writerName = async (client: Db, message: Message) => {
  if (message.author) return message.author.name;

  if (!message.userId) return 'Someone';

  const [row] = await client
    .select({ name: users.fullName, email: users.email })
    .from(users)
    .where(eq(users.id, message.userId))
    .limit(1);

  return row?.name ?? row?.email ?? 'Someone';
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

  const name = await writerName(client, message);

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

  const name = await writerName(client, message);

  await notify(client, {
    userIds: recipients,
    kind: 'core.chat.direct',
    title: `${name} sent you a message`,
    body: snippet(message.body),
    link: chatLink(channel.id, message.threadId),
    entityType: 'chat.channel',
    entityId: channel.id,
    collapseMinutes: 15,
    dedupeKey: `chat:${message.id}:direct`,
    data: { writer: name },
  });
};

const MAX_ASKED = 3;

const bridgeAsker = async (client: Db, channel: Conversation, bridgeId: string) => {
  const [bridge] = await client
    .select({ asksAs: chatBridges.asksAs })
    .from(chatBridges)
    .where(eq(chatBridges.id, bridgeId))
    .limit(1);

  return bridge?.asksAs && (await isMemberIn(client, channel.id, bridge.asksAs))
    ? bridge.asksAs
    : null;
};

const askerOf = (client: Db, channel: Conversation, message: Message) => {
  const who = caller();

  if (message.bridgeId)
    return who.type === 'system' ? bridgeAsker(client, channel, message.bridgeId) : null;

  return message.userId && who.type === 'user' && !who.assistant ? who.userId : null;
};

/**
 * AI employees answer: those mentioned, and the one in a direct conversation, while they are in
 * the conversation and Settings › Chat lets them.
 */
const agentsToAsk = async (client: Db, channel: Conversation, message: Message) => {
  const roster = (await peopleIn(client, channel.id))
    .filter((person) => person.kind === 'agent')
    .map((person) => person.userId);

  const asked = channel.kind === 'direct' ? [...message.mentions, ...roster] : message.mentions;
  const ids = [...new Set(asked)].filter((id) => roster.includes(id));

  return (await answeringAgents(client, ids)).slice(0, MAX_ASKED);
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
  const askerId = await askerOf(client, channel, message);
  const agents = askerId ? await agentsToAsk(client, channel, message) : [];
  const bridges = channel.kind === 'channel' ? await outboundBridges(client, message) : [];

  await enqueueJobs(client, [
    ...agents.map((agentId) => ({
      orgId,
      queue: CHAT_AGENT_QUEUE,
      payload: { messageId: message.id, agentId, askerId },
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
