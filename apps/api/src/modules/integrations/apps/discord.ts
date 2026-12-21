import type { DataField } from '@erxes/core-contract';
import { z } from 'zod';
import {
  appAction,
  type AppHooks,
  defineIntegration,
  DeliveryRefused,
  hookTrigger,
  Text,
} from '@erxes/plugin-sdk/integrations';
import { BotUser, call, type DiscordKeys, keys } from './discordApi';

/**
 * Discord sends a bot's messages over its gateway, not to an address: the gateway runner
 * (`discordGateway.ts`) keeps a session for each connection that listens and publishes what
 * arrives. Subscribing checks the token.
 */
const hooks: AppHooks<DiscordKeys> = {
  scope: z.object({}),
  async subscribe({ keys: bot }) {
    const me = await call(bot, 'GET', '/users/@me', BotUser);

    return { externalId: me.id };
  },
  async unsubscribe() {
    // The gateway session ends once nothing listens on the connection.
  },
  receive() {
    throw new DeliveryRefused('Discord sends messages over its gateway, not to this address');
  },
};

const MESSAGE_OUTPUTS: DataField[] = [
  { key: 'channelId', label: 'Channel id', type: 'text' },
  { key: 'threadId', label: 'Thread id', type: 'text' },
  { key: 'guildId', label: 'Server id', type: 'text' },
  { key: 'messageId', label: 'Message id', type: 'text' },
  { key: 'replyToMessageId', label: 'Replied message id', type: 'text' },
  { key: 'text', label: 'Text', type: 'text' },
  { key: 'userId', label: 'Sender id', type: 'text' },
  { key: 'userName', label: 'Sender name', type: 'text' },
  { key: 'avatarUrl', label: 'Sender picture', type: 'text' },
];

const CHANGE_OUTPUTS: DataField[] = [
  { key: 'channelId', label: 'Channel id', type: 'text' },
  { key: 'threadId', label: 'Thread id', type: 'text' },
  { key: 'messageId', label: 'Message id', type: 'text' },
  { key: 'text', label: 'Text', type: 'text' },
];

const SendInput = z.object({
  channelId: Text.pipe(
    z
      .string()
      .trim()
      .regex(/^\d{5,25}$/, 'a channel id, all digits'),
  ),
  text: Text.pipe(z.string().min(1).max(2000)),
});

const Sent = z.object({ id: Text, channel_id: Text });

const sendMessage = appAction<DiscordKeys, z.output<typeof SendInput>>({
  key: 'send_message',
  label: 'Send a message',
  description: 'The bot posts a message in a channel',
  fields: [
    {
      key: 'channelId',
      label: 'Channel id',
      type: 'text',
      required: true,
      placeholder: '123456789012345678',
      description: 'In Discord, with Developer Mode on: right-click the channel › Copy Channel ID',
    },
    { key: 'text', label: 'Message', type: 'longtext', required: true },
  ],
  outputs: [{ key: 'messageId', label: 'Message id', type: 'text' }],
  input: SendInput,
  async run({ client, input }) {
    const sent = await call(client, 'POST', `/channels/${input.channelId}/messages`, Sent, {
      content: input.text,
      allowed_mentions: { parse: [] },
    });

    return { messageId: sent.id };
  },
});

export const discord = defineIntegration({
  key: 'discord',
  name: 'Discord',
  summary: 'Bridge chat channels to Discord, and start automations from Discord messages.',
  category: 'messaging',
  countries: [],
  permission: 'integrations.manage',
  dashboard: 'https://discord.com/developers/applications',
  keys,
  client: (bot) => bot,
  async verify(bot) {
    await call(bot, 'GET', '/users/@me', BotUser);
  },
  hooks,
  triggers: [
    hookTrigger({
      key: 'message_received',
      on: 'message',
      label: 'Message received',
      description: 'A person posts in a channel the bot can read',
      outputs: MESSAGE_OUTPUTS,
    }),
    hookTrigger({
      key: 'message_edited',
      on: 'message_edited',
      label: 'Message edited',
      description: 'A person changes a message in a channel the bot can read',
      outputs: CHANGE_OUTPUTS,
    }),
    hookTrigger({
      key: 'message_deleted',
      on: 'message_deleted',
      label: 'Message deleted',
      description: 'A message is deleted in a channel the bot can read',
      outputs: CHANGE_OUTPUTS.filter((output) => output.key !== 'text'),
    }),
  ],
  actions: [sendMessage],
});
