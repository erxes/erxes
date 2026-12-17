import type { ChatExternalAuthor } from '@erxes/core-db';
import { chatBridges, chatChannels, enterScope, system, withOrg } from '@erxes/core-db';
import { SLACK_PERSON_SUBTYPES } from '@erxes/core-db/enums';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { afterSend } from '../messageEffects';
import { insertMessage } from '../messageWrites';
import type { Provider } from './providers';

/** A message another app sent over a bridge. */
export interface Incoming {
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
export const receiveBridged = (
  orgId: string,
  bridgeId: string,
  provider: Provider,
  incoming: Incoming,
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

const SlackMessage = z.object({
  type: z.literal('message'),
  subtype: z.enum(SLACK_PERSON_SUBTYPES).optional(),
  channel: z.string(),
  user: z.string(),
  text: z.string(),
  ts: z.string(),
  client_msg_id: z.string().optional(),
  bot_id: z.undefined().optional(),
});

/** Slack's Events API body: the URL check, or a person's message in a channel. */
export const SlackEvent = z.union([
  z.object({ type: z.literal('url_verification'), challenge: z.string() }),
  z.object({ type: z.literal('event_callback'), event: z.unknown() }),
]);

export const slackMessageOf = (event: unknown) => SlackMessage.safeParse(event).data ?? null;

const TelegramFrom = z.object({
  is_bot: z.boolean().optional(),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  username: z.string().optional(),
});

const TelegramMessage = z.object({
  message_id: z.number(),
  chat: z.object({ id: z.number(), title: z.string().optional() }),
  from: TelegramFrom.optional(),
  author_signature: z.string().optional(),
  text: z.string().optional(),
  caption: z.string().optional(),
});

const TelegramUpdate = z.object({
  message: TelegramMessage.optional(),
  channel_post: TelegramMessage.optional(),
});

/** A Telegram update's message, when a person wrote it in the bridged chat. */
export const telegramIncoming = (body: unknown, chatId: string | null): Incoming | null => {
  const update = TelegramUpdate.safeParse(body).data;
  const message = update?.message ?? update?.channel_post;

  if (!message || message.from?.is_bot || String(message.chat.id) !== chatId) return null;

  const from = message.from;

  const name =
    [from?.first_name, from?.last_name].filter(Boolean).join(' ') ||
    from?.username ||
    message.author_signature ||
    message.chat.title ||
    'Telegram';

  return {
    externalId: `${message.chat.id}:${message.message_id}`,
    text: message.text ?? message.caption ?? '',
    author: { name },
  };
};

const text = z.string().trim().min(1);

const WebhookPost = z.object({
  text: text.optional(),
  content: text.optional(),
  message: text.optional(),
  username: text.optional(),
  user_name: text.optional(),
  author: text.optional(),
  avatar_url: z.url().optional(),
  icon_url: z.url().optional(),
  id: z.union([z.string(), z.number()]).optional(),
  post_id: z.string().optional(),
  from_webhook: z.string().optional(),
});

/**
 * Any app's post: `{ text, username, avatar_url, id }`, or Mattermost's and Discord's names for
 * them. Mattermost's own webhook posts come back marked `from_webhook` and are skipped.
 */
export const webhookIncoming = (body: unknown, fallbackId: string): Incoming | null => {
  const post = WebhookPost.safeParse(body).data;

  if (!post || post.from_webhook === 'true') return null;

  const said = post.text ?? post.content ?? post.message;

  if (!said) return null;

  const avatarUrl = post.avatar_url ?? post.icon_url;

  return {
    externalId: String(post.id ?? post.post_id ?? fallbackId),
    text: said,
    author: {
      name: post.username ?? post.user_name ?? post.author ?? 'Webhook',
      ...(avatarUrl ? { avatarUrl } : {}),
    },
  };
};

/** Discord's gateway `MESSAGE_CREATE`, when a person (not a bot or webhook) wrote it. */
const DiscordMessage = z.object({
  id: z.string(),
  channel_id: z.string(),
  content: z.string(),
  webhook_id: z.string().optional(),
  author: z.object({
    id: z.string(),
    username: z.string(),
    global_name: z.string().nullable().optional(),
    avatar: z.string().nullable().optional(),
    bot: z.boolean().optional(),
  }),
});

export const discordIncoming = (data: unknown) => {
  const message = DiscordMessage.safeParse(data).data;

  if (!message || message.webhook_id || message.author.bot) return null;

  const { author } = message;

  return {
    channelId: message.channel_id,
    incoming: {
      externalId: message.id,
      text: message.content,
      author: {
        name: author.global_name ?? author.username,
        ...(author.avatar
          ? { avatarUrl: `https://cdn.discordapp.com/avatars/${author.id}/${author.avatar}.png` }
          : {}),
      },
    } satisfies Incoming,
  };
};
