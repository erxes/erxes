import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { hmacSha256 } from '~/lib/crypto';
import { useTestDatabase } from './db';
import { fakeGateway, urlOf } from './fakeGateway';
import { settle } from './settle';
import { useTwoOrgs } from './support';

const SIGNING_SECRET = 'a1'.repeat(16);

const slackApi = fakeGateway([
  ['auth.test', { ok: true, team_id: 'T1', user_id: 'UBOT' }],
  ['conversations.info', { ok: true, channel: { id: 'C1' } }],
  ['chat.postMessage', { ok: true, ts: '1.1', channel: 'C1' }],
  ['chat.update', { ok: true, ts: '1.1', channel: 'C1' }],
  ['chat.delete', { ok: true, ts: '1.1', channel: 'C1' }],
  [
    'users.info',
    {
      ok: true,
      user: {
        name: 'dana',
        real_name: 'Dana Bat',
        profile: { display_name: 'Dana', image_72: 'https://avatars.example/dana.png' },
      },
    },
  ],
]);

const telegramApi = fakeGateway([
  ['getMe', { ok: true, result: { id: 1, is_bot: true, first_name: 'Bot' } }],
  ['getChat', { ok: true, result: { id: -100, type: 'group', title: 'Team' } }],
  ['setWebhook', { ok: true, result: true }],
  ['sendMessage', { ok: true, result: { message_id: 5 } }],
]);

const discordApi = fakeGateway([
  ['GET /users/@me', { id: '900', username: 'erxes-bot' }],
  ['GET /channels/555/webhooks', []],
  ['POST /channels/555/webhooks', { id: '77', name: 'erxes', token: 'hook-token' }],
  ['GET /channels/555', { id: '555', name: 'general' }],
  ['PATCH /webhooks/77/hook-token/messages/1', { id: '1' }],
  ['DELETE /webhooks/77/hook-token/messages/1', {}],
  ['POST /webhooks/77/hook-token', { id: '1' }],
]);

const form = (body: string) => Object.fromEntries(new URLSearchParams(body));

/** A person's message in Slack's channel C1, as its Events API sends it. */
const said = (text: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    type: 'event_callback',
    event_id: `Ev-${text}`,
    team_id: 'T1',
    event: { type: 'message', channel: 'C1', user: 'U9', text, ts: '2.2', ...extra },
  });

/** Another message event in C1 (an edit, a delete), as the Events API sends it. */
const slackEvent = (id: string, event: Record<string, unknown>) =>
  JSON.stringify({
    type: 'event_callback',
    event_id: id,
    team_id: 'T1',
    event: { type: 'message', channel: 'C1', ...event },
  });

const TelegramHook = z.object({
  url: z.string(),
  secret_token: z.string(),
  allowed_updates: z.array(z.string()),
});

const TelegramSent = z.object({ chat_id: z.string(), text: z.string() });

/** The multipart bodies sent to Discord: a message with files. */
const forms: FormData[] = [];

const DiscordPost = z.object({
  content: z.string(),
  username: z.string(),
  allowed_mentions: z.object({ parse: z.array(z.string()) }),
});

/** A delivery signed as Slack signs it, `age` seconds old. */
const slackHeaders = (raw: string, age = 0) => {
  const timestamp = String(Math.floor(Date.now() / 1000) - age);

  return {
    'Content-Type': 'application/json',
    'X-Slack-Request-Timestamp': timestamp,
    'X-Slack-Signature': `v0=${hmacSha256(SIGNING_SECRET, `v0:${timestamp}:${raw}`, 'hex')}`,
  };
};

describe('chat bridges to Slack and Telegram', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  beforeAll(() => {
    const realFetch = globalThis.fetch;

    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
      const url = urlOf(input);

      if (url.startsWith('https://slack.com/api/')) return slackApi.fetch(input, init);

      if (url.startsWith('https://api.telegram.org/')) return telegramApi.fetch(input, init);

      if (url.startsWith('https://discord.com/api/')) {
        if (init?.body instanceof FormData) forms.push(init.body);

        return discordApi.fetch(input, init);
      }

      return realFetch(input, init);
    });
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  const bridged = async (channelId: string) =>
    (await t.owner().chatMessages.list({ channelId })).data.filter((message) => !message.userId);

  it('posts to Slack as the writer and brings in what people say there, signed', async () => {
    const connection = await t.owner().integrations.connect({
      key: 'slack',
      name: 'Acme Slack',
      keys: { botToken: 'xoxb-1-2-abc', signingSecret: SIGNING_SECRET },
    });

    const channel = await t.owner().chat.create({ name: 'slack-room' });

    const bridge = await t.owner().chatBridges.create({
      channelId: channel.id,
      connectionId: connection.id,
      name: '#general in Slack',
      externalChannelId: 'C1',
    });

    await settle();

    const address = t.url(new URL(bridge.inboundUrl ?? '').pathname);

    // Slack checks the address before it sends anything.
    const check = JSON.stringify({ type: 'url_verification', challenge: 'ch-1' });

    const checked = await fetch(address, {
      method: 'POST',
      headers: slackHeaders(check),
      body: check,
    });

    expect(await checked.json()).toEqual({ challenge: 'ch-1' });

    await t.owner().chatMessages.send({ channelId: channel.id, body: 'Ship it' });
    await settle();

    const posted = slackApi.calls.findLast((call) => call.url.includes('chat.postMessage'));

    expect(form(posted?.body ?? '')).toMatchObject({ channel: 'C1', text: 'Ship it' });
    expect(form(posted?.body ?? '').username).toBeTruthy();

    const hi = said('Hi from Slack');

    expect(
      (await fetch(address, { method: 'POST', headers: slackHeaders(hi), body: hi })).status,
    ).toBe(200);

    // Unsigned, too old, or a bot's own post: nothing comes in.
    const forged = said('forged');

    expect(
      (await fetch(address, { method: 'POST', headers: slackHeaders(said('x')), body: forged }))
        .status,
    ).toBe(401);

    const stale = said('stale');

    expect(
      (await fetch(address, { method: 'POST', headers: slackHeaders(stale, 600), body: stale }))
        .status,
    ).toBe(401);

    const echo = said('Ship it', { bot_id: 'B1' });

    await fetch(address, { method: 'POST', headers: slackHeaders(echo), body: echo });
    await settle();

    expect(await bridged(channel.id)).toMatchObject([
      {
        body: 'Hi from Slack',
        source: 'slack',
        author: { name: 'Dana', avatarUrl: 'https://avatars.example/dana.png' },
      },
    ]);

    // An edit in Slack changes the message it brought in.
    const post = (body: string) =>
      fetch(address, { method: 'POST', headers: slackHeaders(body), body });

    await post(
      slackEvent('Ev-edit', {
        subtype: 'message_changed',
        message: { ts: '2.2', text: 'Hi from Slack, edited', user: 'U9' },
      }),
    );
    await settle();

    expect(await bridged(channel.id)).toMatchObject([{ body: 'Hi from Slack, edited' }]);

    // An edit and a delete in erxes reach the copy erxes posted in Slack.
    const mine = (await t.owner().chatMessages.list({ channelId: channel.id })).data.find(
      (message) => message.body === 'Ship it',
    );

    await t.owner().chatMessages.edit({ id: mine?.id ?? '', body: 'Ship it on Friday' });
    await settle();

    expect(
      form(slackApi.calls.findLast((call) => call.url.includes('chat.update'))?.body ?? ''),
    ).toMatchObject({ channel: 'C1', ts: '1.1', text: 'Ship it on Friday' });

    await t.owner().chatMessages.remove({ id: mine?.id ?? '' });
    await settle();

    expect(
      form(slackApi.calls.findLast((call) => call.url.includes('chat.delete'))?.body ?? ''),
    ).toMatchObject({ channel: 'C1', ts: '1.1' });

    // A delete in Slack takes the message it brought in away.
    await post(slackEvent('Ev-delete', { subtype: 'message_deleted', deleted_ts: '2.2' }));
    await settle();

    expect(await bridged(channel.id)).toEqual([]);
  });

  it('points the Telegram bot at erxes and carries messages both ways', async () => {
    const connection = await t.owner().integrations.connect({
      key: 'telegram',
      name: 'Team bot',
      keys: { botToken: '123456:ABC-DEF' },
    });

    const channel = await t.owner().chat.create({ name: 'telegram-room' });

    const bridge = await t.owner().chatBridges.create({
      channelId: channel.id,
      connectionId: connection.id,
      name: 'Team group',
      externalChannelId: '-100',
    });

    expect(bridge.inboundUrl).toBeNull();

    await settle();

    const hook = TelegramHook.parse(telegramApi.sent('setWebhook'));

    // New messages, and edits; Telegram tells bots of no deletes.
    expect(hook.allowed_updates).toEqual(['message', 'edited_message']);

    const { url, secret_token: token } = hook;

    await fetch(t.url(new URL(url).pathname), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': token },
      body: JSON.stringify({
        update_id: 1,
        message: {
          message_id: 7,
          date: 1_700_000_000,
          chat: { id: -100, type: 'group', title: 'Team' },
          from: { id: 42, is_bot: false, first_name: 'Bold' },
          text: 'Hi from Telegram',
        },
      }),
    });

    await t.owner().chatMessages.send({ channelId: channel.id, body: 'Hello group' });
    await settle();

    expect(await bridged(channel.id)).toMatchObject([
      { body: 'Hi from Telegram', source: 'telegram', author: { name: 'Bold' } },
    ]);
    const sent = TelegramSent.parse(telegramApi.sent('sendMessage'));

    expect(sent.chat_id).toBe('-100');
    expect(sent.text).toContain('Hello group');
  });

  it('posts to Discord as the writer, through a webhook the bot makes once', async () => {
    const connection = await t.owner().integrations.connect({
      key: 'discord',
      name: 'Acme Discord',
      keys: { botToken: `${'a'.repeat(24)}.bbbbbb.${'c'.repeat(27)}` },
    });

    const channel = await t.owner().chat.create({ name: 'discord-room' });

    await t.owner().chatBridges.create({
      channelId: channel.id,
      connectionId: connection.id,
      name: '#general in Discord',
      externalChannelId: '555',
      direction: 'outbound',
    });

    await t.owner().chatMessages.send({ channelId: channel.id, body: 'First' });
    await t.owner().chatMessages.send({ channelId: channel.id, body: 'Second' });
    await settle();

    const made = discordApi.calls.filter(
      (call) => call.method === 'POST' && call.url.endsWith('/channels/555/webhooks'),
    );

    expect(made).toHaveLength(1);

    const posted = DiscordPost.parse(discordApi.sent('/webhooks/77/hook-token'));

    expect(posted.content).toMatch(/First|Second/);
    expect(posted.username).toBeTruthy();
    expect(posted.allowed_mentions.parse).toEqual([]);

    // A file goes as a Discord attachment, its name not repeated as the text.
    const logo = Buffer.from('not really a png');

    const started = await t
      .owner()
      .files.createUpload({ name: 'logo.png', contentType: 'image/png', size: logo.length });

    await fetch(t.url(started.upload.url), {
      method: 'PUT',
      headers: started.upload.headers,
      body: new Uint8Array(logo),
    });
    await t.owner().files.complete({ id: started.file.id });
    await t
      .owner()
      .chatMessages.send({ channelId: channel.id, body: 'logo.png', fileIds: [started.file.id] });
    await settle();

    const multipart = forms.at(-1);
    const file = multipart?.get('files[0]');
    const payload = multipart?.get('payload_json');

    expect(file instanceof File ? file.name : null).toBe('logo.png');
    expect(typeof payload === 'string' && DiscordPost.parse(JSON.parse(payload)).content).toBe('');

    // An edit and a delete in erxes reach the copy, through the same webhook.
    const first = (await t.owner().chatMessages.list({ channelId: channel.id })).data.find(
      (message) => message.body === 'First',
    );

    await t.owner().chatMessages.edit({ id: first?.id ?? '', body: 'First, edited' });
    await settle();
    await t.owner().chatMessages.remove({ id: first?.id ?? '' });
    await settle();

    const changed = discordApi.calls.filter((call) =>
      call.url.endsWith('/webhooks/77/hook-token/messages/1'),
    );

    expect(changed.map((call) => call.method).toSorted()).toEqual(['DELETE', 'PATCH']);
  });
});
