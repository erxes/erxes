import type { ChatExternalAuthor } from '@erxes/core-db';
import { GatewayError, Text } from '@erxes/plugin-sdk/integrations';
import { z } from 'zod';
import {
  botUserId,
  keys as slackKeys,
  type SlackKeys,
  slackPerson,
} from '~/modules/integrations/apps/slackApi';
import { slackPlainText, slackUserIds } from '~/modules/integrations/apps/slackText';
import { RemoteFile } from './inboundFiles';
import type { Provider } from './senders';

/** A message another app sent over a bridge. */
export interface Incoming {
  externalId: string;
  text: string;
  author: ChatExternalAuthor;
  files: RemoteFile[];
  threadExternalId: string | null;
  replyToExternalId: string | null;
  mentionsBot: boolean;
}

const UNTHREADED = { threadExternalId: null, replyToExternalId: null, mentionsBot: false };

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

const slackIncoming = async (
  message: z.output<typeof SlackPayload>,
  bot: SlackKeys,
): Promise<Incoming> => {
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
    replyToExternalId: null,
    mentionsBot: botId !== null && named.includes(botId),
  };
};

const DiscordPayload = z.object({
  channelId: z.string(),
  threadId: z.string().optional(),
  replyToMessageId: z.string().optional(),
  mentionedUserIds: z.array(z.string()).default([]),
  messageId: z.string(),
  text: z.string(),
  userName: z.string(),
  avatarUrl: z.string().optional(),
  attachments: z.array(RemoteFile).default([]),
});

interface Origin {
  provider: Provider;
  externalChannelId: string | null;
  botUserId: string | null;
}

const discordIncoming = (message: z.output<typeof DiscordPayload>, origin: Origin): Incoming => {
  const writtenIn = message.threadId ?? message.channelId;

  return {
    externalId: message.messageId,
    text: message.text,
    author: { name: message.userName, ...picture(message.avatarUrl) },
    files: message.attachments,
    threadExternalId: writtenIn === origin.externalChannelId ? null : writtenIn,
    replyToExternalId: message.replyToMessageId ?? null,
    mentionsBot: origin.botUserId !== null && message.mentionedUserIds.includes(origin.botUserId),
  };
};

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

export const channelsOfMessage = (provider: Provider, payload: unknown) => {
  if (provider === 'webhook') return null;

  if (provider === 'slack') {
    const message = SlackPayload.safeParse(payload).data;

    return message ? [message.channelId] : [];
  }

  if (provider === 'discord') {
    const message = DiscordPayload.safeParse(payload).data;

    return message ? [message.channelId, ...(message.threadId ? [message.threadId] : [])] : [];
  }

  const message = TelegramPayload.safeParse(payload).data;

  return message && !message.fromIsBot ? [message.chatId] : [];
};

const telegramName = (message: z.output<typeof TelegramPayload>) =>
  [message.firstName, message.lastName].filter(Boolean).join(' ') ||
  message.fromUsername ||
  message.authorSignature ||
  message.chatTitle ||
  'Telegram';

/** The message as chat keeps it; Slack is asked who wrote it (`users:read`). */
export const incomingOf = async (
  origin: Origin,
  payload: unknown,
  keys: () => Promise<unknown>,
): Promise<Incoming | null> => {
  if (origin.provider === 'slack')
    return slackIncoming(SlackPayload.parse(payload), slackKeys.parse(await keys()));

  if (origin.provider === 'discord') return discordIncoming(DiscordPayload.parse(payload), origin);

  if (origin.provider === 'telegram') {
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
