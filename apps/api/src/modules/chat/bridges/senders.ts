import type { CHAT_BRIDGE_PROVIDERS } from '@erxes/core-db/enums';
import { GatewayError } from '@erxes/plugin-sdk/integrations';
import { z } from 'zod';
import { OutboundError } from '~/lib/outbound';
import { logger } from '~/logger';
import {
  cannotReach,
  DISCORD_FILE_MAX_BYTES,
  call as discordCall,
  deletePosted as discordDelete,
  deleteTheirs as discordDeleteTheirs,
  editPosted as discordEdit,
  ensureThread,
  forgetThread,
  keys as discordKeys,
  postAs as discordPost,
} from '~/modules/integrations/apps/discordApi';
import {
  deletePosted as slackDelete,
  editPosted as slackEdit,
  call as slackCall,
  keys as slackKeys,
  postAs as slackPost,
} from '~/modules/integrations/apps/slackApi';
import {
  call as telegramCall,
  keys as telegramKeys,
} from '~/modules/integrations/apps/telegramApi';
import { keys as webhookKeys, postToApp } from '~/modules/integrations/apps/webhookApp';

const log = logger.child({ component: 'chat-bridge-senders' });

export type Provider = (typeof CHAT_BRIDGE_PROVIDERS)[number];

/** A file the message carries, with its bytes. */
export interface OutgoingFile {
  name: string;
  contentType: string;
  body: Buffer;
}

/** A message going out: what it says, who wrote it in erxes, and its files. */
export interface Outgoing {
  text: string;
  name: string;
  avatarUrl: string | null;
  /** Set for a reply: the first words of the message it answers. */
  replyTo: string | null;
  threadExternalId: string | null;
  /** Attached in the app (`fileMaxBytes`). */
  files: OutgoingFile[];
  /** The rest, named in the text to open in erxes. */
  notedFiles: string[];
  links: OutgoingLink[];
}

interface OutgoingLink {
  title: string;
  url: string;
}

/** The app refused, or could not be reached: what it said, for the bridge's `lastError`. */
export const refusalOf = (error: unknown) =>
  error instanceof GatewayError || error instanceof OutboundError ? error.message : null;

const plainLink = (link: OutgoingLink) => `${link.title}: ${link.url}`;

/** The text as the app shows it: the reply's quote above, the files left in erxes below. */
const quoted = (message: Outgoing, linkOf = plainLink) => {
  const text = message.replyTo
    ? `> ${message.replyTo.replaceAll('\n', ' ').slice(0, 80)}\n${message.text}`
    : message.text;

  const noted = message.notedFiles.length ? `\n📎 ${message.notedFiles.join(', ')} (in erxes)` : '';
  const links = message.links.map((link) => `\n📎 ${linkOf(link)}`).join('');

  return `${text}${noted}${links}`.trim();
};

const slackEscaped = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const unquoted = (message: Outgoing) => ({ ...message, replyTo: null });

const slackText = (message: Outgoing) =>
  quoted(
    message.threadExternalId ? unquoted(message) : message,
    (link) => `<${link.url}|${slackEscaped(link.title)}>`,
  );

const channelOf = (externalChannelId: string | null) => {
  if (!externalChannelId) throw new GatewayError("The bridge doesn't say which channel", null);

  return externalChannelId;
};

interface Bridged {
  /** The connection's keys, opened. */
  keys: unknown;
  externalChannelId: string | null;
}

interface Driver {
  /**
   * Posts as the message's writer, their name and picture where the app allows it; answers the
   * copy's id in the app when the app gives one, for later edits and deletes.
   */
  send(bridge: Bridged, message: Outgoing): Promise<string | null>;
  /** Checks the connection reaches the app's channel (the bot is in it). */
  reach(bridge: Bridged): Promise<unknown>;
  /** The largest file it attaches; without it, files go as their names. */
  fileMaxBytes?: number;
  /** Changes the text of the copy erxes posted. */
  edit?(bridge: Bridged, externalId: string, message: Outgoing): Promise<unknown>;
  /**
   * Deletes a message in the app: the copy erxes posted, or (`theirs`) one written there,
   * where the connection may delete other people's messages.
   */
  remove?(bridge: Bridged, removed: Removed): Promise<unknown>;
}

interface Removed {
  externalId: string;
  threadExternalId: string | null;
  theirs: boolean;
}

const inThreadOrChannel = async <T>(
  { channelId, threadExternalId }: { channelId: string; threadExternalId: string | null },
  inThread: (threadId: string) => Promise<T>,
  inChannel: () => Promise<T>,
) => {
  if (!threadExternalId) return inChannel();

  try {
    return await inThread(threadExternalId);
  } catch (error) {
    if (!cannotReach(error)) throw error;

    log.info({ err: error, channelId, threadExternalId }, 'chat bridge: not in the Discord thread');
    forgetThread(channelId, threadExternalId);

    return inChannel();
  }
};

/** Telegram's text: the writer's name above it, as a bot can't post under another name. */
const telegramText = (message: Outgoing) => `${message.name}:\n${quoted(message)}`.slice(0, 4096);

/** A Telegram message id: erxes keeps the ones written there as `<chat>:<message>`. */
const telegramId = (externalId: string) => externalId.split(':').at(-1) ?? externalId;

const SentTelegram = z.object({ message_id: z.union([z.string(), z.number()]).transform(String) });

export const DRIVERS: Record<Provider, Driver> = {
  slack: {
    send: ({ keys, externalChannelId }, message) =>
      slackPost(slackKeys.parse(keys), channelOf(externalChannelId), {
        ...message,
        text: slackText(message),
      }),
    reach: ({ keys, externalChannelId }) =>
      slackCall(slackKeys.parse(keys), 'conversations.info', z.unknown(), {
        channel: channelOf(externalChannelId),
      }),
    edit: ({ keys, externalChannelId }, ts, message) =>
      slackEdit(slackKeys.parse(keys), channelOf(externalChannelId), ts, slackText(message)),
    // A bot deletes only its own messages in Slack.
    remove: ({ keys, externalChannelId }, { externalId, theirs }) =>
      theirs
        ? Promise.resolve()
        : slackDelete(slackKeys.parse(keys), channelOf(externalChannelId), externalId),
  },
  discord: {
    send: ({ keys, externalChannelId }, message) => {
      const bot = discordKeys.parse(keys);
      const channelId = channelOf(externalChannelId);

      return inThreadOrChannel(
        { channelId, threadExternalId: message.threadExternalId },
        async (root) =>
          discordPost(
            bot,
            channelId,
            { ...message, text: quoted(unquoted(message)) },
            await ensureThread(bot, channelId, root, message.replyTo ?? ''),
          ),
        () => discordPost(bot, channelId, { ...message, text: quoted(message) }),
      );
    },
    fileMaxBytes: DISCORD_FILE_MAX_BYTES,
    reach: ({ keys, externalChannelId }) =>
      discordCall(
        discordKeys.parse(keys),
        'GET',
        `/channels/${encodeURIComponent(channelOf(externalChannelId))}`,
        z.unknown(),
      ),
    edit: ({ keys, externalChannelId }, messageId, message) => {
      const bot = discordKeys.parse(keys);
      const channelId = channelOf(externalChannelId);

      return inThreadOrChannel(
        { channelId, threadExternalId: message.threadExternalId },
        (threadId) =>
          discordEdit(bot, { channelId, threadId, messageId }, quoted(unquoted(message))),
        () => discordEdit(bot, { channelId, threadId: null, messageId }, quoted(message)),
      );
    },
    remove: ({ keys, externalChannelId }, { externalId, threadExternalId, theirs }) => {
      const bot = discordKeys.parse(keys);
      const channelId = channelOf(externalChannelId);

      const removeIn = (threadId: string | null) =>
        (theirs ? discordDeleteTheirs : discordDelete)(bot, {
          channelId,
          threadId,
          messageId: externalId,
        });

      return inThreadOrChannel({ channelId, threadExternalId }, removeIn, () => removeIn(null));
    },
  },
  telegram: {
    send: async ({ keys, externalChannelId }, message) =>
      (
        await telegramCall(telegramKeys.parse(keys), 'sendMessage', SentTelegram, {
          chat_id: channelOf(externalChannelId),
          text: telegramText(message),
          link_preview_options: { is_disabled: true },
        })
      ).message_id,
    reach: ({ keys, externalChannelId }) =>
      telegramCall(telegramKeys.parse(keys), 'getChat', z.unknown(), {
        chat_id: channelOf(externalChannelId),
      }),
    edit: ({ keys, externalChannelId }, id, message) =>
      telegramCall(telegramKeys.parse(keys), 'editMessageText', z.unknown(), {
        chat_id: channelOf(externalChannelId),
        message_id: telegramId(id),
        text: telegramText(message),
      }),
    // A group's admin bot deletes anyone's messages; otherwise only its own.
    remove: ({ keys, externalChannelId }, { externalId }) =>
      telegramCall(telegramKeys.parse(keys), 'deleteMessage', z.unknown(), {
        chat_id: channelOf(externalChannelId),
        message_id: telegramId(externalId),
      }),
  },
  webhook: {
    send: async ({ keys }, message) => {
      await postToApp(webhookKeys.parse(keys), { ...message, text: quoted(message) });

      return null;
    },
    // The app's channel is the webhook itself; nothing to ask without posting.
    reach: () => Promise.resolve(),
  },
};
