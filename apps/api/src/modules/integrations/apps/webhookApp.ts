import type { DataField } from '@erxes/core-contract';
import { z } from 'zod';
import { sha256 } from '~/lib/crypto';
import { postOutbound } from '~/lib/outbound';
import {
  appAction,
  type AppHooks,
  defineIntegration,
  GatewayError,
  hookTrigger,
  secret,
  Text,
} from '@erxes/plugin-sdk/integrations';

export const keys = z.object({
  outgoingUrl: secret(
    'Incoming webhook address of the app',
    z
      .url({ protocol: /^https?$/ })
      .trim()
      .max(2000),
  ).optional(),
});

export type WebhookKeys = z.output<typeof keys>;

/** A message going to the app: Slack's incoming-webhook shape, which most chat apps take. */
export const postToApp = async (
  { outgoingUrl }: WebhookKeys,
  message: { text: string; name: string; avatarUrl: string | null },
) => {
  if (!outgoingUrl) throw new GatewayError('Add the app’s incoming webhook address first', null);

  const answer = await postOutbound(
    outgoingUrl,
    JSON.stringify({
      text: message.text,
      username: message.name,
      ...(message.avatarUrl ? { icon_url: message.avatarUrl } : {}),
    }),
    { 'Content-Type': 'application/json; charset=utf-8' },
  );

  if (answer.status < 200 || answer.status >= 300)
    throw new GatewayError(
      `The app answered ${answer.status}: ${answer.body.slice(0, 200)}`,
      answer.status,
    );
};

const said = z.string().trim().min(1);

/** What apps post: `{ text, username, avatar_url, id }`, or Mattermost's and Discord's names. */
const Post = z.object({
  text: said.optional(),
  content: said.optional(),
  message: said.optional(),
  username: said.optional(),
  user_name: said.optional(),
  author: said.optional(),
  avatar_url: z.url().optional(),
  icon_url: z.url().optional(),
  id: Text.optional(),
  post_id: Text.optional(),
  from_webhook: z.string().optional(),
});

/**
 * The connection's address (a chat bridge's setup shows it) takes the app's outgoing webhook:
 * its path is signed, so nothing else is checked. Mattermost marks the posts of its
 * own webhooks `from_webhook` (erxes's, coming back): those are skipped. A post sent again
 * (no id) is the same event, by its body.
 */
const hooks: AppHooks<WebhookKeys> = {
  scope: z.object({}),
  subscribe: () => Promise.resolve({ externalId: 'webhook' }),
  unsubscribe: () => Promise.resolve(),
  receive(delivery) {
    const post = Post.safeParse(delivery.body).data;
    const text = post?.text ?? post?.content ?? post?.message;

    if (!post || !text || post.from_webhook === 'true') return { events: [] };

    const id = post.id ?? post.post_id ?? sha256(delivery.raw);

    return {
      events: [
        {
          id,
          type: 'message',
          payload: {
            messageId: id,
            text,
            userName: post.username ?? post.user_name ?? post.author ?? 'Webhook',
            avatarUrl: post.avatar_url ?? post.icon_url,
          },
        },
      ],
    };
  },
};

const MESSAGE_OUTPUTS: DataField[] = [
  { key: 'messageId', label: 'Message id', type: 'text' },
  { key: 'text', label: 'Text', type: 'text' },
  { key: 'userName', label: 'Sender name', type: 'text' },
  { key: 'avatarUrl', label: 'Sender picture', type: 'text' },
];

const SendInput = z.object({
  text: Text.pipe(z.string().min(1).max(8000)),
  name: Text.pipe(z.string().trim().min(1).max(80)).optional(),
});

const sendMessage = appAction<WebhookKeys, z.output<typeof SendInput>>({
  key: 'send_message',
  label: 'Send a message',
  description: "Posts a message to the app's incoming webhook",
  fields: [
    { key: 'text', label: 'Message', type: 'longtext', required: true, displayText: true },
    { key: 'name', label: 'Sender name', type: 'text', required: false, placeholder: 'erxes' },
  ],
  input: SendInput,
  async run({ client, input }) {
    await postToApp(client, { text: input.text, name: input.name ?? 'erxes', avatarUrl: null });

    return {};
  },
});

export const webhookApp = defineIntegration({
  key: 'webhook',
  name: 'Webhook',
  summary:
    'Chat with any app that has incoming and outgoing webhooks: Mattermost, Rocket.Chat, Google Chat, n8n.',
  category: 'messaging',
  countries: [],
  permission: 'integrations.manage',
  keys,
  client: (values) => values,
  verify: () => Promise.resolve(),
  hooks,
  triggers: [
    hookTrigger({
      key: 'message_received',
      on: 'message',
      label: 'Message received',
      description: 'The app posts to the connection’s address',
      outputs: MESSAGE_OUTPUTS,
    }),
  ],
  actions: [sendMessage],
});
