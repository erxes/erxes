import type { ChatExternalAuthor } from '@erxes/core-db';
import {
  chatBridgePosts,
  chatBridges,
  chatChannels,
  chatMessages,
  enterScope,
  events,
  system,
  withOrg,
} from '@erxes/core-db';
import { GatewayError, Text } from '@erxes/plugin-sdk/integrations';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import {
  botUserId,
  keys as slackKeys,
  type SlackKeys,
  slackPerson,
} from '~/modules/integrations/apps/slackApi';
import { slackPlainText, slackUserIds } from '~/modules/integrations/apps/slackText';
import { defineJob } from '~/modules/jobs/jobs';
import { afterSend } from '../messageEffects';
import { insertMessage } from '../messageWrites';
import { CHAT_INBOUND_QUEUE } from '../names';
import { asked, sendChoices, threadOf } from './bridgedAsks';
import { bridgeKeys } from './bridges.service';
import { copyFiles, RemoteFile } from './inboundFiles';
import type { Provider } from './senders';

/** A message another app sent over a bridge. */
interface Incoming {
  externalId: string;
  text: string;
  author: ChatExternalAuthor;
  files: RemoteFile[];
  threadExternalId: string | null;
  mentionsBot: boolean;
}

const UNTHREADED = { threadExternalId: null, mentionsBot: false };

/** What chat keeps of it: its text, and its files once copied into erxes. */
interface Received {
  text: string;
  fileIds: string[];
}

const MAX_TEXT = 8000;

/**
 * Saves a bridged app's message in its channel and relays it to the channel's other bridges.
 * A paused or outbound-only bridge, or an archived channel, takes nothing; a message that
 * already arrived (an app's retry) is skipped. A message of files alone says their names, as
 * erxes's own do.
 */
const receiveBridged = (
  orgId: string,
  bridgeId: string,
  provider: Provider,
  incoming: Incoming,
  received: Received,
) =>
  enterScope(system('chat bridge'), orgId, () =>
    withOrg(orgId, async (tx) => {
      const [found] = await tx
        .select({ bridge: chatBridges, channel: chatChannels })
        .from(chatBridges)
        .innerJoin(chatChannels, eq(chatChannels.id, chatBridges.channelId))
        .where(
          and(
            eq(chatBridges.id, bridgeId),
            ne(chatBridges.status, 'paused'),
            ne(chatBridges.direction, 'outbound'),
            isNull(chatChannels.archivedAt),
          ),
        )
        .limit(1);

      const text = received.text.trim().slice(0, MAX_TEXT);

      if (!found || !text) return [];

      const { mentions, choices } = await asked(tx, found.channel.id, {
        text,
        mentionsBot: incoming.mentionsBot,
      });

      const threadId = await threadOf(tx, found.bridge, incoming.threadExternalId);

      const message = await insertMessage(tx, {
        channelId: found.channel.id,
        threadId,
        body: text,
        mentions,
        fileIds: received.fileIds,
        bridged: {
          bridgeId,
          source: provider,
          externalId: incoming.externalId,
          author: incoming.author,
        },
      });

      await tx
        .update(chatBridges)
        .set({ lastReceivedAt: new Date() })
        .where(eq(chatBridges.id, bridgeId));

      if (message && incoming.threadExternalId && !threadId)
        await tx
          .insert(chatBridgePosts)
          .values({ bridgeId, messageId: message.id, externalId: incoming.threadExternalId });

      if (message) await afterSend(tx, found.channel, message);

      return message && found.bridge.asksAs && found.bridge.direction === 'both' ? choices : [];
    }),
  );

const picture = (url: string | undefined) => (url ? { avatarUrl: url } : {});

const SlackPayload = z.object({
  channelId: z.string(),
  userId: z.string(),
  text: z.string(),
  messageTs: z.string(),
  threadTs: z.string().optional(),
  botUserId: z.string().optional(),
});

const MAX_NAMED = 20;

const theBot = (bot: SlackKeys, message: z.output<typeof SlackPayload>) =>
  message.botUserId
    ? Promise.resolve(message.botUserId)
    : botUserId(bot).catch((error: unknown) => {
        if (error instanceof GatewayError) return null;

        throw error;
      });

const slackIncoming = async (message: z.output<typeof SlackPayload>, bot: SlackKeys) => {
  const named = slackUserIds(message.text);
  const ids = [...new Set([message.userId, ...named.slice(0, MAX_NAMED)])];

  const people = new Map(
    await Promise.all(ids.map(async (id) => [id, await slackPerson(bot, id)] as const)),
  );

  const botId = named.length ? await theBot(bot, message) : null;

  return {
    externalId: message.messageTs,
    text: slackPlainText(
      message.text,
      new Map([...people].map(([id, person]) => [id, person.name])),
    ),
    author: people.get(message.userId) ?? { name: message.userId },
    files: [],
    threadExternalId:
      message.threadTs && message.threadTs !== message.messageTs ? message.threadTs : null,
    mentionsBot: botId !== null && named.includes(botId),
  };
};

const DiscordPayload = z.object({
  channelId: z.string(),
  messageId: z.string(),
  text: z.string(),
  userName: z.string(),
  avatarUrl: z.string().optional(),
  attachments: z.array(RemoteFile).default([]),
});

const TelegramPayload = z.object({
  chatId: Text,
  messageId: Text,
  text: z.string().optional(),
  fromIsBot: z.boolean().optional(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  fromUsername: z.string().optional(),
  authorSignature: z.string().optional(),
  chatTitle: z.string().optional(),
});

const WebhookPayload = z.object({
  messageId: Text,
  text: z.string(),
  userName: z.string(),
  avatarUrl: z.string().optional(),
});

/** The app's channel a message was written in; null for a Webhook connection, which is one. */
export const channelOfMessage = (provider: Provider, payload: unknown) => {
  if (provider === 'slack') return SlackPayload.safeParse(payload).data?.channelId;

  if (provider === 'discord') return DiscordPayload.safeParse(payload).data?.channelId;

  if (provider === 'telegram') {
    const message = TelegramPayload.safeParse(payload).data;

    return message && !message.fromIsBot ? message.chatId : undefined;
  }

  return null;
};

const telegramName = (message: z.output<typeof TelegramPayload>) =>
  [message.firstName, message.lastName].filter(Boolean).join(' ') ||
  message.fromUsername ||
  message.authorSignature ||
  message.chatTitle ||
  'Telegram';

/** The message as chat keeps it; Slack is asked who wrote it (`users:read`). */
const incomingOf = async (
  provider: Provider,
  payload: unknown,
  keys: () => Promise<unknown>,
): Promise<Incoming | null> => {
  if (provider === 'slack')
    return slackIncoming(SlackPayload.parse(payload), slackKeys.parse(await keys()));

  if (provider === 'discord') {
    const message = DiscordPayload.parse(payload);

    return {
      externalId: message.messageId,
      text: message.text,
      author: { name: message.userName, ...picture(message.avatarUrl) },
      files: message.attachments,
      ...UNTHREADED,
    };
  }

  if (provider === 'telegram') {
    const message = TelegramPayload.parse(payload);

    return message.text
      ? {
          externalId: `${message.chatId}:${message.messageId}`,
          text: message.text,
          author: { name: telegramName(message) },
          files: [],
          ...UNTHREADED,
        }
      : null;
  }

  const message = WebhookPayload.parse(payload);

  return {
    externalId: message.messageId,
    text: message.text,
    author: { name: message.userName, ...picture(message.avatarUrl) },
    files: [],
    ...UNTHREADED,
  };
};

/** Whether the message already came in (an app's retry, or this job's): its files aren't copied again. */
const alreadyIn = (orgId: string, bridge: { channelId: string }, provider: Provider, id: string) =>
  withOrg(orgId, async (tx) => {
    const [row] = await tx
      .select({ id: chatMessages.id })
      .from(chatMessages)
      .where(
        and(
          eq(chatMessages.channelId, bridge.channelId),
          eq(chatMessages.source, provider),
          eq(chatMessages.externalId, id),
        ),
      )
      .limit(1);

    return Boolean(row);
  });

/** The text it says: its own, or the names of its files when it is only files. */
const textOf = (incoming: Incoming, missed: string[]) => {
  const names = incoming.files.map((file) => file.name).join(', ');
  const text = incoming.text.trim() || names;

  return missed.length ? `${text}\n📎 ${missed.join(', ')} (stayed in the app)` : text;
};

const Payload = z.object({ eventId: z.string(), bridgeId: z.string() });

/**
 * Brings one app message in over one bridge: the event the app's `message_received` trigger
 * published, read again here so the app is asked who wrote it, and its files are copied into
 * erxes, outside any transaction.
 */
export const chatInboundJob = defineJob({
  queue: CHAT_INBOUND_QUEUE,
  payload: Payload,
  retry: { attempts: 5, delay: 15, maxDelay: 900 },
  async handle({ orgId, payload }) {
    const found = await withOrg(orgId, async (tx) => {
      const [row] = await tx
        .select({ payload: events.payload, bridge: chatBridges })
        .from(events)
        .innerJoin(chatBridges, eq(chatBridges.id, payload.bridgeId))
        .where(eq(events.id, payload.eventId))
        .limit(1);

      return row;
    });

    if (!found) return;

    const { bridge } = found;

    const incoming = await incomingOf(bridge.provider, found.payload, async () =>
      withOrg(orgId, async (tx) => (await bridgeKeys(tx, bridge)).keys),
    );

    if (!incoming || (await alreadyIn(orgId, bridge, bridge.provider, incoming.externalId))) return;

    const { fileIds, missed } = await copyFiles(orgId, incoming.files);

    const choices = await receiveBridged(orgId, bridge.id, bridge.provider, incoming, {
      text: textOf(incoming, missed),
      fileIds,
    });

    if (choices.length)
      await sendChoices(orgId, bridge, incoming.threadExternalId ?? incoming.externalId, choices);
  },
});
