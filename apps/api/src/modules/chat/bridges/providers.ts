import type { CHAT_BRIDGE_PROVIDERS } from '@erxes/core-db/enums';
import { z } from 'zod';
import { requestOutbound } from '~/lib/outbound';

export type Provider = (typeof CHAT_BRIDGE_PROVIDERS)[number];

/** The other app refused: `reason` is what it said, shown to whoever set the bridge up. */
export class BridgeRefused extends Error {}

/** A bridge's opened secrets and where it posts. */
export interface BridgeKeys {
  secret: string | null;
  inboundSecret: string | null;
  externalChannelId: string | null;
}

/** A message going out: what it says and who wrote it in erxes. */
export interface Outgoing {
  text: string;
  name: string;
  avatarUrl: string | null;
  /** Set for a reply: the first words of the message it answers. */
  replyTo: string | null;
}

const need = (value: string | null, what: string) => {
  if (!value) throw new BridgeRefused(`The bridge has no ${what}`);

  return value;
};

/** An app's answer as JSON, or null when it isn't any. */
export const jsonOf = (text: string): unknown => {
  try {
    return text ? z.json().parse(JSON.parse(text)) : null;
  } catch {
    return null;
  }
};

const callJson = async (
  url: string,
  body: unknown,
  headers: Record<string, string> = {},
  method = 'POST',
) => {
  const answer = await requestOutbound(url, {
    method,
    body: body === undefined ? '' : JSON.stringify(body),
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
    maxBytes: 64 * 1024,
  }).catch((error: unknown) => {
    throw new BridgeRefused(error instanceof Error ? error.message : 'the app did not answer');
  });

  const text = answer.body.toString('utf8');

  return { status: answer.status, json: jsonOf(text), text };
};

const quoted = (message: Outgoing) =>
  message.replyTo
    ? `> ${message.replyTo.replaceAll('\n', ' ').slice(0, 80)}\n${message.text}`
    : message.text;

const SlackAnswer = z.object({ ok: z.boolean(), error: z.string().optional() });

const slackCall = async (token: string, method: string, body: Record<string, unknown>) => {
  const answer = await callJson(`https://slack.com/api/${method}`, body, {
    Authorization: `Bearer ${token}`,
  });

  const parsed = SlackAnswer.safeParse(answer.json);

  if (!parsed.success || !parsed.data.ok)
    throw new BridgeRefused(`Slack: ${parsed.data?.error ?? `answered ${answer.status}`}`);

  return answer.json;
};

const TELEGRAM = 'https://api.telegram.org';

const telegramCall = async (token: string, method: string, body: Record<string, unknown>) => {
  const answer = await callJson(`${TELEGRAM}/bot${token}/${method}`, body);

  const parsed = z
    .object({ ok: z.boolean(), description: z.string().optional() })
    .safeParse(answer.json);

  if (!parsed.success || !parsed.data.ok)
    throw new BridgeRefused(`Telegram: ${parsed.data?.description ?? `answered ${answer.status}`}`);
};

const expectOk = (app: string, answer: { status: number; text: string }) => {
  if (answer.status < 200 || answer.status >= 300)
    throw new BridgeRefused(`${app} answered ${answer.status}: ${answer.text.slice(0, 200)}`);
};

const DISCORD_API = 'https://discord.com/api/v10';

interface ProviderDriver {
  /** Checks the tokens when the bridge is saved. */
  verify: (keys: BridgeKeys) => Promise<void>;
  send: (keys: BridgeKeys, message: Outgoing) => Promise<void>;
  /** Points the app at the bridge's inbound address (Telegram's webhook). */
  connect?: (keys: BridgeKeys, inboundUrl: string) => Promise<void>;
  disconnect?: (keys: BridgeKeys) => Promise<void>;
}

/**
 * Slack: a bot token (`chat:write`, `chat:write.customize`, `users:read`) posts as each writer;
 * the app's Event Subscriptions send `message.channels` to the inbound address, signed.
 * Discord: a channel webhook posts as each writer; a bot token reads the channel through the
 * gateway. Telegram: a bot posts and its webhook is set to the inbound address. Webhook: a
 * Slack-style incoming-webhook address; the app posts JSON `{ text, username }` back.
 */
export const DRIVERS: Record<Provider, ProviderDriver> = {
  slack: {
    async verify(keys) {
      await slackCall(need(keys.secret, 'bot token'), 'auth.test', {});
      need(keys.externalChannelId, 'Slack channel id');
    },
    async send(keys, message) {
      await slackCall(need(keys.secret, 'bot token'), 'chat.postMessage', {
        channel: need(keys.externalChannelId, 'Slack channel id'),
        text: quoted(message),
        username: message.name,
        ...(message.avatarUrl ? { icon_url: message.avatarUrl } : {}),
        unfurl_links: false,
      });
    },
  },
  discord: {
    async verify(keys) {
      expectOk(
        'Discord',
        await callJson(need(keys.secret, 'webhook address'), undefined, {}, 'GET'),
      );

      if (keys.inboundSecret)
        expectOk(
          'Discord',
          await callJson(
            `${DISCORD_API}/users/@me`,
            undefined,
            { Authorization: `Bot ${keys.inboundSecret}` },
            'GET',
          ),
        );
    },
    async send(keys, message) {
      const url = new URL(need(keys.secret, 'webhook address'));

      url.searchParams.set('wait', 'true');
      expectOk(
        'Discord',
        await callJson(url.toString(), {
          content: quoted(message).slice(0, 2000),
          username: message.name.slice(0, 80),
          ...(message.avatarUrl ? { avatar_url: message.avatarUrl } : {}),
          allowed_mentions: { parse: [] },
        }),
      );
    },
  },
  telegram: {
    async verify(keys) {
      await telegramCall(need(keys.secret, 'bot token'), 'getMe', {});
      need(keys.externalChannelId, 'Telegram chat id');
    },
    async send(keys, message) {
      await telegramCall(need(keys.secret, 'bot token'), 'sendMessage', {
        chat_id: need(keys.externalChannelId, 'Telegram chat id'),
        text: `${message.name}:\n${quoted(message)}`.slice(0, 4096),
        disable_web_page_preview: true,
      });
    },
    async connect(keys, inboundUrl) {
      await telegramCall(need(keys.secret, 'bot token'), 'setWebhook', {
        url: inboundUrl,
        allowed_updates: ['message', 'channel_post'],
      });
    },
    async disconnect(keys) {
      if (keys.secret) await telegramCall(keys.secret, 'deleteWebhook', {});
    },
  },
  webhook: {
    async verify(keys) {
      need(keys.secret, 'webhook address');
    },
    async send(keys, message) {
      expectOk(
        'The app',
        await callJson(need(keys.secret, 'webhook address'), {
          text: quoted(message),
          username: message.name,
          ...(message.avatarUrl ? { icon_url: message.avatarUrl } : {}),
        }),
      );
    },
  },
};
