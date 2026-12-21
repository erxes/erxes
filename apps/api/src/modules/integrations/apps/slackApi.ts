import { z } from 'zod';
import { GatewayError, gatewayHttp, parse, secret, Text } from '@erxes/plugin-sdk/integrations';

export const keys = z.object({
  botToken: secret(
    'Bot token',
    z
      .string()
      .trim()
      .regex(/^xoxb-[\w-]+$/, 'the Bot User OAuth Token, which starts with xoxb-'),
  ),
  signingSecret: secret(
    'Signing secret',
    z
      .string()
      .trim()
      .regex(
        /^[a-f0-9]{32}$/,
        'the 32 letters and digits under Basic Information › App Credentials',
      ),
  ),
});

export type SlackKeys = z.output<typeof keys>;

const Failure = z.object({ ok: z.literal(false), error: z.string() });

/** `auth.test`: the bot's workspace and its own user, whose messages are its own. */
export const Identity = z.object({ team_id: Text, user_id: Text, team: z.string().optional() });

const failed = (error: string) =>
  new GatewayError(
    error === 'invalid_auth' || error === 'not_authed' || error === 'account_inactive'
      ? 'Slack did not accept the bot token'
      : `Slack: ${error}`,
    null,
  );

/**
 * A Web API method, with the bot's token. The form encoding every method takes (read methods
 * refuse JSON); Slack answers 200 with `ok: false` when it refuses.
 */
export const call = async <T>(
  { botToken }: SlackKeys,
  method: string,
  result: z.ZodType<T>,
  body: Record<string, string> = {},
) => {
  const text = await gatewayHttp(
    'Slack',
    'https://slack.com/api',
    {},
  )(`/${method}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${botToken}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(body).toString(),
  });

  const what = `an unreadable ${method} answer`;
  const refused = Failure.safeParse(parse('Slack', z.unknown(), text, what));

  if (refused.success) throw failed(refused.data.error);

  return parse('Slack', result, text, what);
};

const Person = z.object({
  user: z.object({
    name: z.string(),
    real_name: z.string().optional(),
    profile: z.object({ display_name: z.string().optional(), image_72: z.string().optional() }),
  }),
});

/** Who a Slack user is (`users:read`): their shown name and picture; their id when Slack won't say. */
export const slackPerson = async (bot: SlackKeys, userId: string) => {
  try {
    const { user } = await call(bot, 'users.info', Person, { user: userId });

    return {
      name: user.profile.display_name || user.real_name || user.name,
      ...(user.profile.image_72 ? { avatarUrl: user.profile.image_72 } : {}),
    };
  } catch (error) {
    if (error instanceof GatewayError) return { name: userId };

    throw error;
  }
};

/** Posts as someone else (`chat:write.customize`): their name and picture on the message. */
export const postAs = async (
  bot: SlackKeys,
  channelId: string,
  message: {
    text: string;
    name: string;
    avatarUrl: string | null;
    threadExternalId: string | null;
  },
) =>
  (
    await call(bot, 'chat.postMessage', z.object({ ts: z.string() }), {
      channel: channelId,
      text: message.text,
      username: message.name,
      unfurl_links: 'false',
      ...(message.avatarUrl ? { icon_url: message.avatarUrl } : {}),
      ...(message.threadExternalId ? { thread_ts: message.threadExternalId } : {}),
    })
  ).ts;

export const botUserId = async (bot: SlackKeys) => (await call(bot, 'auth.test', Identity)).user_id;

/** Changes the text of a message the app posted (its `ts`). */
export const editPosted = (bot: SlackKeys, channelId: string, ts: string, text: string) =>
  call(bot, 'chat.update', z.unknown(), { channel: channelId, ts, text });

/** Deletes a message the app posted. */
export const deletePosted = (bot: SlackKeys, channelId: string, ts: string) =>
  call(bot, 'chat.delete', z.unknown(), { channel: channelId, ts });
