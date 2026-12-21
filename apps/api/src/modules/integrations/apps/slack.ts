import type { ActionField, DataField } from '@erxes/core-contract';
import { SLACK_PERSON_SUBTYPES } from '@erxes/core-db/integrationEnums';
import { z } from 'zod';
import { hmacSha256, safeEqual } from '~/lib/crypto';
import {
  appAction,
  type AppHooks,
  defineIntegration,
  DeliveryRefused,
  hookTrigger,
  Text,
} from '@erxes/plugin-sdk/integrations';
import { call, Identity, keys, type SlackKeys } from './slackApi';

/** Slack signs each delivery; one older than this is a replay. */
const MAX_AGE_SECONDS = 300;

const Envelope = z.union([
  z.object({ type: z.literal('url_verification'), challenge: z.string() }),
  z.object({
    type: z.literal('event_callback'),
    event_id: z.string(),
    team_id: z.string(),
    event: z.unknown(),
    authorizations: z
      .array(z.object({ user_id: z.string(), is_bot: z.boolean().optional() }))
      .optional(),
  }),
]);

/** A person's message: no bot wrote it, and it is not an edit, a join or a deletion. */
const PersonMessage = z.object({
  type: z.literal('message'),
  subtype: z.enum(SLACK_PERSON_SUBTYPES).optional(),
  bot_id: z.undefined().optional(),
  channel: z.string(),
  user: z.string(),
  text: z.string(),
  ts: z.string(),
  thread_ts: z.string().optional(),
});

/** A person changed their message; the app's own edits (of erxes's posts) carry its bot_id. */
const Changed = z.object({
  type: z.literal('message'),
  subtype: z.literal('message_changed'),
  channel: z.string(),
  message: z.object({
    ts: z.string(),
    text: z.string(),
    user: z.string(),
    bot_id: z.undefined().optional(),
  }),
});

const Deleted = z.object({
  type: z.literal('message'),
  subtype: z.literal('message_deleted'),
  channel: z.string(),
  deleted_ts: z.string(),
});

/** An edit or a delete, as the app's events. */
const changeOf = (event: unknown) => {
  const changed = Changed.safeParse(event).data;

  if (changed)
    return {
      type: 'message_edited',
      payload: {
        channelId: changed.channel,
        messageTs: changed.message.ts,
        text: changed.message.text,
      },
    };

  const deleted = Deleted.safeParse(event).data;

  return deleted
    ? {
        type: 'message_deleted',
        payload: { channelId: deleted.channel, messageTs: deleted.deleted_ts },
      }
    : null;
};

const signed = (headers: Record<string, string>, raw: string, signingSecret: string) => {
  const timestamp = headers['x-slack-request-timestamp'] ?? '';
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));

  if (!timestamp || !(age <= MAX_AGE_SECONDS)) return false;

  return safeEqual(
    headers['x-slack-signature'] ?? '',
    `v0=${hmacSha256(signingSecret, `v0:${timestamp}:${raw}`, 'hex')}`,
  );
};

/**
 * Slack sends a workspace's events to the one Request URL of its app (Event Subscriptions),
 * which the member pastes there: core can't set it, so subscribing only checks the token and
 * keeps the signing secret as the delivery's secret.
 */
const hooks: AppHooks<SlackKeys> = {
  scope: z.object({}),
  async subscribe({ keys: bot }) {
    const me = await call(bot, 'auth.test', Identity);

    return { externalId: me.team_id, secret: bot.signingSecret };
  },
  async unsubscribe() {
    // The Request URL stays in the Slack app until the member removes it there.
  },
  receive(delivery, signingSecret) {
    if (!signed(delivery.headers, delivery.raw, signingSecret))
      throw new DeliveryRefused('the Slack signature does not match');

    const envelope = Envelope.safeParse(delivery.body).data;

    if (envelope?.type === 'url_verification')
      return { reply: { status: 200, body: { challenge: envelope.challenge } }, events: [] };

    if (!envelope) return { events: [] };

    const change = changeOf(envelope.event);

    if (change) return { events: [{ id: envelope.event_id, ...change }] };

    const message = PersonMessage.safeParse(envelope.event).data;

    if (!message) return { events: [] };

    return {
      events: [
        {
          id: envelope.event_id,
          type: 'message',
          payload: {
            teamId: envelope.team_id,
            channelId: message.channel,
            userId: message.user,
            text: message.text,
            messageTs: message.ts,
            threadTs: message.thread_ts,
            botUserId: envelope.authorizations?.find((who) => who.is_bot)?.user_id,
          },
        },
      ],
    };
  },
};

const MESSAGE_OUTPUTS: DataField[] = [
  { key: 'channelId', label: 'Channel id', type: 'text' },
  { key: 'userId', label: 'Sender id', type: 'text' },
  { key: 'text', label: 'Text', type: 'text' },
  { key: 'messageTs', label: 'Message timestamp', type: 'text' },
  { key: 'threadTs', label: 'Thread timestamp', type: 'text' },
  { key: 'teamId', label: 'Workspace id', type: 'text' },
];

const channelField: ActionField = {
  key: 'channelId',
  label: 'Channel id',
  type: 'text',
  required: true,
  placeholder: 'C0123456789',
  description: "In Slack: the channel's name › About › Channel ID. Invite the app there first.",
};

const SendInput = z.object({
  channelId: Text.pipe(z.string().trim().min(1).max(40)),
  text: Text.pipe(z.string().min(1).max(40_000)),
});

const Posted = z.object({ ts: z.string(), channel: z.string() });

const sendMessage = appAction<SlackKeys, z.output<typeof SendInput>>({
  key: 'send_message',
  label: 'Send a message',
  description: 'The app posts a message in a channel',
  fields: [channelField, { key: 'text', label: 'Message', type: 'longtext', required: true }],
  outputs: [
    { key: 'messageTs', label: 'Message timestamp', type: 'text' },
    { key: 'channelId', label: 'Channel id', type: 'text' },
  ],
  input: SendInput,
  async run({ client, input }) {
    const posted = await call(client, 'chat.postMessage', Posted, {
      channel: input.channelId,
      text: input.text,
    });

    return { messageTs: posted.ts, channelId: posted.channel };
  },
});

export const slack = defineIntegration({
  key: 'slack',
  name: 'Slack',
  summary: 'Bridge chat channels to Slack, and start automations from Slack messages.',
  category: 'messaging',
  countries: [],
  permission: 'integrations.manage',
  dashboard: 'https://api.slack.com/apps',
  keys,
  client: (bot) => bot,
  async verify(bot) {
    await call(bot, 'auth.test', Identity);
  },
  hooks,
  triggers: [
    hookTrigger({
      key: 'message_received',
      on: 'message',
      label: 'Message received',
      description: 'A person posts in a channel the app is in',
      outputs: MESSAGE_OUTPUTS,
    }),
    hookTrigger({
      key: 'message_edited',
      on: 'message_edited',
      label: 'Message edited',
      description: 'A person changes a message in a channel the app is in',
      outputs: MESSAGE_OUTPUTS.filter((output) => output.key !== 'userId'),
    }),
    hookTrigger({
      key: 'message_deleted',
      on: 'message_deleted',
      label: 'Message deleted',
      description: 'A message is deleted in a channel the app is in',
      outputs: MESSAGE_OUTPUTS.filter((output) => ['channelId', 'messageTs'].includes(output.key)),
    }),
  ],
  actions: [sendMessage],
});
