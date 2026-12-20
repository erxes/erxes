import { z } from 'zod';
import {
  GatewayError,
  gatewayHttp,
  json,
  parse,
  secret,
  Text,
} from '@erxes/plugin-sdk/integrations';

export const keys = z.object({
  botToken: secret(
    'Bot token',
    z
      .string()
      .trim()
      .regex(
        /^[\w-]{20,}\.[\w-]{4,}\.[\w-]{20,}$/,
        "the token under the Developer Portal's Bot tab",
      ),
  ),
});

export type DiscordKeys = z.output<typeof keys>;

const API = 'https://discord.com/api/v10';

/** `GET /users/@me`: the bot itself, whose own messages are skipped. */
export const BotUser = z.object({ id: Text, username: z.string() });

const failed = (error: unknown) =>
  error instanceof GatewayError && error.status === 401
    ? new GatewayError('Discord did not accept the bot token', 401)
    : error;

/** A REST call as the bot. */
export const call = async <T>(
  { botToken }: DiscordKeys,
  method: 'GET' | 'POST',
  path: string,
  result: z.ZodType<T>,
  body?: Record<string, unknown>,
) => {
  const text = await gatewayHttp(
    'Discord',
    API,
    {},
  )(path, {
    method,
    headers: { Authorization: `Bot ${botToken}` },
    ...(body ? { body: json(body) } : {}),
  }).catch((error: unknown) => {
    throw failed(error);
  });

  return parse('Discord', result, text, `an unreadable ${path} answer`);
};

const Webhook = z.object({ id: Text, name: z.string().nullable(), token: z.string().optional() });

/** The channel's webhook erxes posts through, by channel; Discord keeps it until removed. */
const webhooks = new Map<string, { id: string; token: string }>();

const WEBHOOK_NAME = 'erxes';

/** The channel's erxes webhook (`Manage Webhooks`), made the first time. */
const webhookOf = async (bot: DiscordKeys, channelId: string) => {
  const known = webhooks.get(channelId);

  if (known) return known;

  const listed = await call(bot, 'GET', `/channels/${channelId}/webhooks`, z.array(Webhook));
  const found = listed.find((hook) => hook.name === WEBHOOK_NAME && hook.token);

  const hook =
    found ??
    (await call(bot, 'POST', `/channels/${channelId}/webhooks`, Webhook, { name: WEBHOOK_NAME }));

  if (!hook.token) throw new GatewayError('Discord made a webhook without a token', null);

  const kept = { id: hook.id, token: hook.token };

  webhooks.set(channelId, kept);

  return kept;
};

/** A file to attach: what Discord shows and its bytes. */
interface DiscordFile {
  name: string;
  contentType: string;
  body: Buffer;
}

/** The largest file a webhook attaches on a server without boosts. */
export const DISCORD_FILE_MAX_BYTES = 10 * 1024 * 1024;

interface Posted {
  text: string;
  name: string;
  avatarUrl: string | null;
  files?: DiscordFile[];
}

/** The webhook's body: JSON, or a form with the files beside it as `files[n]`. */
const bodyOf = (message: Posted) => {
  const payload = {
    content: message.text.slice(0, 2000),
    username: message.name.slice(0, 80),
    ...(message.avatarUrl ? { avatar_url: message.avatarUrl } : {}),
    allowed_mentions: { parse: [] },
  };

  if (!message.files?.length) return json(payload);

  const form = new FormData();

  form.append('payload_json', json(payload));
  message.files.slice(0, 10).forEach((file, index) => {
    form.append(
      `files[${index}]`,
      new Blob([new Uint8Array(file.body)], { type: file.contentType }),
      file.name,
    );
  });

  return form;
};

const Sent = z.object({ id: Text });

type Hook = { id: string; token: string };

const post = async (hook: Hook, message: Posted) => {
  const text = await gatewayHttp(
    'Discord',
    API,
    {},
  )(`/webhooks/${hook.id}/${hook.token}?wait=true`, {
    method: 'POST',
    body: bodyOf(message),
  });

  return parse('Discord', Sent, text, 'an unreadable webhook answer').id;
};

/** Runs `run` with the channel's erxes webhook, made again once when someone removed it. */
const withWebhook = async <T>(
  bot: DiscordKeys,
  channelId: string,
  run: (hook: Hook) => Promise<T>,
) => {
  try {
    return await run(await webhookOf(bot, channelId));
  } catch (error) {
    if (!(error instanceof GatewayError) || error.status !== 404) throw error;

    webhooks.delete(channelId);

    return run(await webhookOf(bot, channelId));
  }
};

/**
 * Posts in a channel under someone else's name and picture, through its erxes webhook; answers
 * the message's id in Discord.
 */
export const postAs = (bot: DiscordKeys, channelId: string, message: Posted) =>
  withWebhook(bot, channelId, (hook) => post(hook, message));

const hookMessage = (hook: Hook, messageId: string) =>
  `/webhooks/${hook.id}/${hook.token}/messages/${encodeURIComponent(messageId)}`;

/** Changes the text of a message the erxes webhook posted. */
export const editPosted = (bot: DiscordKeys, channelId: string, messageId: string, text: string) =>
  withWebhook(bot, channelId, async (hook) => {
    await gatewayHttp(
      'Discord',
      API,
      {},
    )(hookMessage(hook, messageId), {
      method: 'PATCH',
      body: json({ content: text.slice(0, 2000), allowed_mentions: { parse: [] } }),
    });
  });

/** Deletes a message the erxes webhook posted. */
export const deletePosted = (bot: DiscordKeys, channelId: string, messageId: string) =>
  withWebhook(bot, channelId, async (hook) => {
    await gatewayHttp('Discord', API, {})(hookMessage(hook, messageId), { method: 'DELETE' });
  });

/** Deletes someone's message, as the bot: it needs Manage Messages in the channel. */
export const deleteTheirs = async (bot: DiscordKeys, channelId: string, messageId: string) => {
  await gatewayHttp(
    'Discord',
    API,
    {},
  )(`/channels/${encodeURIComponent(channelId)}/messages/${encodeURIComponent(messageId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bot ${bot.botToken}` },
  }).catch((error: unknown) => {
    throw failed(error);
  });
};
