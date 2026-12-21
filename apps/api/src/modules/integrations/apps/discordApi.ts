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

const UNKNOWN_CHANNEL = 10_003;
const UNKNOWN_MESSAGE = 10_008;
const THREAD_EXISTS = 160_004;

const codeOf = (error: GatewayError) =>
  Number(/"code":\s*(\d+)/.exec(error.message)?.[1] ?? Number.NaN);

export const cannotReach = (error: unknown): error is GatewayError =>
  error instanceof GatewayError && (error.status === 403 || error.status === 404);

const ThreadChannel = z.object({ id: Text, parent_id: Text.nullish() });

const THREAD_NAME_MAX = 100;

const threads = new Map<string, string>();

const threadKey = (channelId: string, messageId: string) => `${channelId}:${messageId}`;

const threadNamed = (name: string) =>
  name.replaceAll(/\s+/g, ' ').trim().slice(0, THREAD_NAME_MAX).trim() || 'Thread';

const existingThread = async (bot: DiscordKeys, channelId: string, threadId: string) => {
  try {
    const found = await call(
      bot,
      'GET',
      `/channels/${encodeURIComponent(threadId)}`,
      ThreadChannel,
    );

    return found.parent_id === channelId ? found.id : null;
  } catch (error) {
    if (cannotReach(error)) return null;

    throw error;
  }
};

const startThread = async (
  bot: DiscordKeys,
  channelId: string,
  messageId: string,
  name: string,
) => {
  try {
    const made = await call(
      bot,
      'POST',
      `/channels/${encodeURIComponent(channelId)}/messages/${encodeURIComponent(messageId)}/threads`,
      ThreadChannel,
      { name: threadNamed(name) },
    );

    return made.id;
  } catch (error) {
    if (error instanceof GatewayError && codeOf(error) === THREAD_EXISTS) return messageId;

    const existing = cannotReach(error) ? await existingThread(bot, channelId, messageId) : null;

    if (existing) return existing;

    throw error;
  }
};

export const ensureThread = async (
  bot: DiscordKeys,
  channelId: string,
  messageId: string,
  name: string,
) => {
  const key = threadKey(channelId, messageId);
  const known = threads.get(key);

  if (known) return known;

  const threadId = await startThread(bot, channelId, messageId, name);

  threads.set(key, threadId);

  return threadId;
};

export const forgetThread = (channelId: string, messageId: string) =>
  threads.delete(threadKey(channelId, messageId));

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

const inThread = (threadId: string | null, before: '?' | '&') =>
  threadId ? `${before}thread_id=${encodeURIComponent(threadId)}` : '';

const post = async (hook: Hook, message: Posted, threadId: string | null) => {
  const text = await gatewayHttp(
    'Discord',
    API,
    {},
  )(`/webhooks/${hook.id}/${hook.token}?wait=true${inThread(threadId, '&')}`, {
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

    if ([UNKNOWN_CHANNEL, UNKNOWN_MESSAGE].includes(codeOf(error))) throw error;

    webhooks.delete(channelId);

    return run(await webhookOf(bot, channelId));
  }
};

/**
 * Posts in a channel under someone else's name and picture, through its erxes webhook; answers
 * the message's id in Discord.
 */
export const postAs = (
  bot: DiscordKeys,
  channelId: string,
  message: Posted,
  threadId: string | null = null,
) => withWebhook(bot, channelId, (hook) => post(hook, message, threadId));

interface PostedAt {
  channelId: string;
  threadId: string | null;
  messageId: string;
}

const hookMessage = (hook: Hook, { messageId, threadId }: PostedAt) =>
  `/webhooks/${hook.id}/${hook.token}/messages/${encodeURIComponent(messageId)}${inThread(threadId, '?')}`;

/** Changes the text of a message the erxes webhook posted. */
export const editPosted = (bot: DiscordKeys, at: PostedAt, text: string) =>
  withWebhook(bot, at.channelId, async (hook) => {
    await gatewayHttp(
      'Discord',
      API,
      {},
    )(hookMessage(hook, at), {
      method: 'PATCH',
      body: json({ content: text.slice(0, 2000), allowed_mentions: { parse: [] } }),
    });
  });

/** Deletes a message the erxes webhook posted. */
export const deletePosted = (bot: DiscordKeys, at: PostedAt) =>
  withWebhook(bot, at.channelId, async (hook) => {
    await gatewayHttp('Discord', API, {})(hookMessage(hook, at), { method: 'DELETE' });
  });

/** Deletes someone's message, as the bot: it needs Manage Messages in the channel. */
export const deleteTheirs = async (bot: DiscordKeys, at: PostedAt) => {
  const writtenIn = encodeURIComponent(at.threadId ?? at.channelId);

  await gatewayHttp(
    'Discord',
    API,
    {},
  )(`/channels/${writtenIn}/messages/${encodeURIComponent(at.messageId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bot ${bot.botToken}` },
  }).catch((error: unknown) => {
    throw failed(error);
  });
};
