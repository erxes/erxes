import type { ChatExternalAuthor } from '@erxes/core-db';
import { chatBridges, chatChannels, enterScope, events, system, withOrg } from '@erxes/core-db';
import { Text } from '@erxes/plugin-sdk/integrations';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { keys as slackKeys, slackPerson } from '~/modules/integrations/apps/slackApi';
import { defineJob } from '~/modules/jobs/jobs';
import { afterSend } from '../messageEffects';
import { insertMessage } from '../messageWrites';
import { CHAT_INBOUND_QUEUE } from '../names';
import { bridgeKeys } from './bridges.service';
import type { Provider } from './senders';

/** A message another app sent over a bridge. */
interface Incoming {
  externalId: string;
  text: string;
  author: ChatExternalAuthor;
}

const MAX_TEXT = 8000;

/**
 * Saves a bridged app's message in its channel and relays it to the channel's other bridges.
 * A paused or outbound-only bridge, or an archived channel, takes nothing; a message that
 * already arrived (an app's retry) is skipped.
 */
const receiveBridged = (orgId: string, bridgeId: string, provider: Provider, incoming: Incoming) =>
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

      const text = incoming.text.trim().slice(0, MAX_TEXT);

      if (!found || !text) return false;

      const message = await insertMessage(tx, {
        channelId: found.channel.id,
        body: text,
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

      if (message) await afterSend(tx, found.channel, message);

      return Boolean(message);
    }),
  );

const picture = (url: string | undefined) => (url ? { avatarUrl: url } : {});

const SlackPayload = z.object({
  channelId: z.string(),
  userId: z.string(),
  text: z.string(),
  messageTs: z.string(),
});

const DiscordPayload = z.object({
  channelId: z.string(),
  messageId: z.string(),
  text: z.string(),
  userName: z.string(),
  avatarUrl: z.string().optional(),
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
  if (provider === 'slack') {
    const message = SlackPayload.parse(payload);

    return {
      externalId: message.messageTs,
      text: message.text,
      author: await slackPerson(slackKeys.parse(await keys()), message.userId),
    };
  }

  if (provider === 'discord') {
    const message = DiscordPayload.parse(payload);

    return {
      externalId: message.messageId,
      text: message.text,
      author: { name: message.userName, ...picture(message.avatarUrl) },
    };
  }

  if (provider === 'telegram') {
    const message = TelegramPayload.parse(payload);

    return message.text
      ? {
          externalId: `${message.chatId}:${message.messageId}`,
          text: message.text,
          author: { name: telegramName(message) },
        }
      : null;
  }

  const message = WebhookPayload.parse(payload);

  return {
    externalId: message.messageId,
    text: message.text,
    author: { name: message.userName, ...picture(message.avatarUrl) },
  };
};

const Payload = z.object({ eventId: z.string(), bridgeId: z.string() });

/**
 * Brings one app message in over one bridge: the event the app's `message_received` trigger
 * published, read again here so the app is asked who wrote it outside any transaction.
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

    if (incoming) await receiveBridged(orgId, bridge.id, bridge.provider, incoming);
  },
});
