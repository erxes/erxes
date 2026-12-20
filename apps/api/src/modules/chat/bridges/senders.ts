import type { CHAT_BRIDGE_PROVIDERS } from '@erxes/core-db/enums';
import { GatewayError } from '@erxes/plugin-sdk/integrations';
import { z } from 'zod';
import { OutboundError } from '~/lib/outbound';
import {
  DISCORD_FILE_MAX_BYTES,
  call as discordCall,
  keys as discordKeys,
  postAs as discordPost,
} from '~/modules/integrations/apps/discordApi';
import {
  call as slackCall,
  keys as slackKeys,
  postAs as slackPost,
} from '~/modules/integrations/apps/slackApi';
import {
  call as telegramCall,
  keys as telegramKeys,
} from '~/modules/integrations/apps/telegramApi';
import { keys as webhookKeys, postToApp } from '~/modules/integrations/apps/webhookApp';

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
  /** Attached in the app (`fileMaxBytes`). */
  files: OutgoingFile[];
  /** The rest, named in the text to open in erxes. */
  notedFiles: string[];
}

/** The app refused, or could not be reached: what it said, for the bridge's `lastError`. */
export const refusalOf = (error: unknown) =>
  error instanceof GatewayError || error instanceof OutboundError ? error.message : null;

/** The text as the app shows it: the reply's quote above, the files left in erxes below. */
const quoted = (message: Outgoing) => {
  const text = message.replyTo
    ? `> ${message.replyTo.replaceAll('\n', ' ').slice(0, 80)}\n${message.text}`
    : message.text;

  const noted = message.notedFiles.length ? `\n📎 ${message.notedFiles.join(', ')} (in erxes)` : '';

  return `${text}${noted}`.trim();
};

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
  /** Posts as the message's writer: their name and picture where the app allows it. */
  send(bridge: Bridged, message: Outgoing): Promise<unknown>;
  /** Checks the connection reaches the app's channel (the bot is in it). */
  reach(bridge: Bridged): Promise<unknown>;
  /** The largest file it attaches; without it, files go as their names. */
  fileMaxBytes?: number;
}

export const DRIVERS: Record<Provider, Driver> = {
  slack: {
    send: ({ keys, externalChannelId }, message) =>
      slackPost(slackKeys.parse(keys), channelOf(externalChannelId), {
        ...message,
        text: quoted(message),
      }),
    reach: ({ keys, externalChannelId }) =>
      slackCall(slackKeys.parse(keys), 'conversations.info', z.unknown(), {
        channel: channelOf(externalChannelId),
      }),
  },
  discord: {
    send: ({ keys, externalChannelId }, message) =>
      discordPost(discordKeys.parse(keys), channelOf(externalChannelId), {
        ...message,
        text: quoted(message),
      }),
    fileMaxBytes: DISCORD_FILE_MAX_BYTES,
    reach: ({ keys, externalChannelId }) =>
      discordCall(
        discordKeys.parse(keys),
        'GET',
        `/channels/${encodeURIComponent(channelOf(externalChannelId))}`,
        z.unknown(),
      ),
  },
  telegram: {
    send: ({ keys, externalChannelId }, message) =>
      telegramCall(telegramKeys.parse(keys), 'sendMessage', z.unknown(), {
        chat_id: channelOf(externalChannelId),
        text: `${message.name}:\n${quoted(message)}`.slice(0, 4096),
        link_preview_options: { is_disabled: true },
      }),
    reach: ({ keys, externalChannelId }) =>
      telegramCall(telegramKeys.parse(keys), 'getChat', z.unknown(), {
        chat_id: channelOf(externalChannelId),
      }),
  },
  webhook: {
    send: ({ keys }, message) =>
      postToApp(webhookKeys.parse(keys), { ...message, text: quoted(message) }),
    // The app's channel is the webhook itself; nothing to ask without posting.
    reach: () => Promise.resolve(),
  },
};
