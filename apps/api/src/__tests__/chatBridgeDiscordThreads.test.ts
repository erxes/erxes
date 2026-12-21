import { events } from '@erxes/core-db';
import { count, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { config } from '~/config';
import { discordGateway } from '~/modules/integrations/discordGateway';
import { adminDb, useTestDatabase } from './db';
import { fakeDiscord, fakeSocket } from './fakeDiscord';
import { urlOf } from './fakeGateway';
import { connectProvider, fakeModel, inSteps } from './fakeModel';
import { settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-discord-thread-tests';
const BOT = { id: '900', username: 'erxes-bot' };
const DANA = { id: '42', username: 'dana', global_name: 'Dana' };
const TABLE = 'Month,Revenue\nMay,9';

const published = async () => {
  const [row] = await adminDb()
    .select({ total: count() })
    .from(events)
    .where(like(events.type, 'app.discord.%'));

  return row?.total ?? 0;
};

describe('Discord threads and AI employees over a bridge', { timeout: 180_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const discord = fakeDiscord(BOT.id);
  const gateway = fakeSocket();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let opsDesk: Awaited<ReturnType<typeof teamAgent>>;
  let aria: Awaited<ReturnType<typeof teamAgent>>;
  let connectionId = '';

  const bridged = async (memberIds: string[], asksAs: string | null) => {
    const external = discord.channel();
    const channel = await t.owner().chat.create({ name: `discord-${external}`, memberIds });

    await t.owner().chatBridges.create({
      channelId: channel.id,
      connectionId,
      name: external,
      externalChannelId: external,
      asksAs,
    });
    await settle();

    return { channelId: channel.id, external };
  };

  beforeAll(async () => {
    const realFetch = globalThis.fetch;

    vi.stubGlobal('WebSocket', gateway.Socket);
    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) =>
      urlOf(input).startsWith(discord.api) ? discord.fetch(input, init) : realFetch(input, init),
    );

    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    opsDesk = await teamAgent(t.owner(), 'Ops desk');
    aria = await teamAgent(t.owner(), 'Aria Chen');
    connectionId = (
      await t.owner().integrations.connect({
        key: 'discord',
        name: 'Acme Discord',
        keys: { botToken: `${'a'.repeat(24)}.bbbbbb.${'c'.repeat(27)}` },
      })
    ).id;

    await bridged([], null);
    discordGateway.start();
    await vi.waitUntil(gateway.isOpen, { timeout: 30_000 });
  });

  afterAll(async () => {
    discordGateway.stop();
    vi.unstubAllGlobals();
    await model.close();
  });

  const arrive = async (type: string, data: Record<string, unknown>) => {
    const before = await published();

    gateway.dispatch(type, data);
    await expect.poll(published, { timeout: 30_000 }).toBeGreaterThan(before);
    await settle();
  };

  const say = async (
    where: string,
    content: string,
    extra: { mentions?: (typeof BOT)[]; replyTo?: string } = {},
  ) => {
    const id = discord.nextId();

    discord.messages.set(id, where);
    await arrive('MESSAGE_CREATE', {
      id,
      channel_id: where,
      guild_id: '1',
      content,
      author: DANA,
      mentions: extra.mentions ?? [],
      message_reference: extra.replyTo && { message_id: extra.replyTo, channel_id: where },
    });

    return id;
  };

  const messages = async (channelId: string) =>
    (await t.owner().chatMessages.list({ channelId })).data.filter(
      (message) => message.kind === 'message',
    );

  const idOf = async (channelId: string, body: string) =>
    (await messages(channelId)).find((message) => message.body === body)?.id ?? '';

  const replies = async (id: string) =>
    (await t.owner().chatMessages.thread({ id })).replies.map((reply) => reply.body);

  const tell = async (input: { channelId: string; body: string; threadId?: string }) => {
    const sent = await t.owner().chatMessages.send(input);

    await settle();

    return sent;
  };

  const threadsAsked = () => discord.calls.filter((call) => call.endsWith('/threads')).length;

  it('keeps thread messages and native replies under the message they answer', async () => {
    const { channelId, external } = await bridged([], null);
    const root = await say(external, 'Discord root');

    discord.threads.set(root, { parent: external, name: 'Discord root' });
    gateway.dispatch('THREAD_CREATE', { id: root, parent_id: external });
    await say(root, 'Tracked thread');
    await say(external, 'Native reply', { replyTo: root });

    const untracked = await say(external, 'Second root');

    await say(untracked, 'Untracked thread');

    expect(await replies(await idOf(channelId, 'Discord root'))).toEqual([
      'Tracked thread',
      'Native reply',
    ]);
    expect(await replies(await idOf(channelId, 'Second root'))).toEqual(['Untracked thread']);

    const kickoff = await tell({ channelId, body: 'Kickoff' });
    const posted = discord.posts.at(-1)?.id ?? '';

    await say(external, 'On it', { replyTo: posted });
    await say(posted, 'In its thread');

    expect(await replies(kickoff.id)).toEqual(['On it', 'In its thread']);
    expect((await messages(channelId)).map((message) => message.body).toSorted()).toEqual([
      'Discord root',
      'Kickoff',
      'Second root',
    ]);
  });

  it('answers in a Discord thread that is older than the bridge', async () => {
    const { channelId, external } = await bridged([], null);
    const listed = discord.nextId();
    const deleted = discord.nextId();

    discord.threads.set(listed, { parent: external, name: 'Old plans' });
    gateway.dispatch('GUILD_CREATE', {
      id: '1',
      threads: [
        { id: listed, parent_id: external },
        { id: deleted, parent_id: external },
      ],
    });
    gateway.dispatch('THREAD_DELETE', { id: deleted });

    await say(listed, 'Still on?');
    await say(listed, 'Anyone?');
    await say(deleted, 'From a thread that is gone');

    const rootId = await idOf(channelId, 'Still on?');

    await tell({ channelId, body: 'Yes, Friday', threadId: rootId });

    expect(await replies(rootId)).toEqual(['Anyone?', 'Yes, Friday']);
    expect((await messages(channelId)).map((message) => message.body)).toEqual(['Still on?']);
    expect(discord.posts.at(-1)).toMatchObject({ in: listed, content: 'Yes, Friday' });
  });

  it('follows edits and deletes made inside a Discord thread', async () => {
    const { channelId, external } = await bridged([], null);
    const root = await say(external, 'Root');

    gateway.dispatch('THREAD_LIST_SYNC', { threads: [{ id: root, parent_id: external }] });

    const reply = await say(root, 'Draft');
    const rootId = await idOf(channelId, 'Root');

    await arrive('MESSAGE_UPDATE', {
      id: reply,
      channel_id: root,
      content: 'Final',
      edited_timestamp: '2026-12-21T00:00:00Z',
    });

    expect(await replies(rootId)).toEqual(['Final']);

    await arrive('MESSAGE_DELETE', { id: reply, channel_id: root });

    expect(await replies(rootId)).toEqual([]);
  });

  it('answers an employee named in Discord in one thread, with its files', async () => {
    model.script(
      inSteps(
        {
          tools: [
            {
              tool: 'createArtifact',
              input: { format: 'csv', title: 'Revenue by month', content: TABLE },
            },
          ],
        },
        { text: 'Here is the revenue.' },
      ),
    );

    const { external } = await bridged([t.ids.member, opsDesk.userId], t.ids.member);
    const asked = await say(external, '@Ops desk\nsend me revenue');
    const answer = discord.posts.at(-1);

    expect(discord.threads.get(asked)).toEqual({
      parent: external,
      name: '@Ops desk send me revenue',
    });
    expect(answer).toMatchObject({
      in: asked,
      username: 'Ops desk',
      content: 'Here is the revenue.',
    });
    expect(answer?.files.map((file) => [file.name, file.type])).toEqual([
      ['Revenue-by-month.csv', 'text/csv'],
    ]);
    expect(await answer?.files[0]?.text()).toBe(TABLE);

    const made = threadsAsked();

    model.script(() => ({ text: 'June is not in yet.' }));
    await say(asked, '@Ops desk and June?');

    expect(discord.posts.at(-1)).toMatchObject({ in: asked, content: 'June is not in yet.' });
    expect(threadsAsked()).toBe(made);
  });

  it('asks the only employee when the bot is mentioned, or lists them when there are several', async () => {
    model.script(() => ({ text: 'All green.' }));

    const single = await bridged([t.ids.member, opsDesk.userId], t.ids.member);
    const status = await say(single.external, '<@900> status?', { mentions: [BOT] });

    expect(discord.posts.at(-1)).toMatchObject({
      in: status,
      username: 'Ops desk',
      content: 'All green.',
    });

    const several = await bridged([t.ids.member, opsDesk.userId, aria.userId], t.ids.member);
    const calls = model.chats().length;
    const which = await say(several.external, '<@900> status?', { mentions: [BOT] });

    expect(model.chats().length).toBe(calls);
    expect(discord.posts.at(-1)?.in).toBe(which);
    expect(discord.posts.at(-1)?.content).toMatch(
      /^Mention an AI employee by name: (@Ops desk, @Aria Chen|@Aria Chen, @Ops desk)$/,
    );
  });

  it('stays quiet without a sponsor, or for an employee outside the channel', async () => {
    model.script(() => ({ text: 'Should not happen.' }));

    const calls = model.chats().length;
    const posts = discord.posts.length;
    const off = await bridged([opsDesk.userId, aria.userId], null);

    await say(off.external, '@Ops desk hello');
    await say(off.external, '<@900> hello', { mentions: [BOT] });

    const outsider = await bridged([t.ids.member, opsDesk.userId], t.ids.member);

    await say(outsider.external, '@Aria Chen hello');

    expect(model.chats().length).toBe(calls);
    expect(discord.posts).toHaveLength(posts);
    expect(await messages(outsider.channelId)).toMatchObject([{ mentions: [] }]);
  });

  it('uses a thread people already opened on the message', async () => {
    const { channelId, external } = await bridged([], null);
    const root = await say(external, 'Lunch?');

    discord.threads.set(root, { parent: external, name: 'Lunch' });
    await tell({ channelId, body: 'At noon', threadId: await idOf(channelId, 'Lunch?') });

    expect(discord.posts.at(-1)).toMatchObject({ in: root, content: 'At noon' });
  });

  it('quotes in the channel when the bot may not make threads', async () => {
    const { channelId, external } = await bridged([], null);

    discord.withoutThreads.add(external);
    await say(external, 'Is it shipped?');

    const reply = await tell({
      channelId,
      body: 'Yes',
      threadId: await idOf(channelId, 'Is it shipped?'),
    });

    const posted = discord.posts.at(-1);

    expect(posted).toMatchObject({ in: external, content: '> Is it shipped?\nYes' });

    await t.owner().chatMessages.edit({ id: reply.id, body: 'Yes, today' });
    await settle();

    expect(posted?.content).toBe('> Is it shipped?\nYes, today');

    const { data } = await t.owner().chatBridges.list({ channelId });

    expect(data.map((bridge) => bridge.status)).toEqual(['active']);
  });

  it('carries an edit and a delete to the copy inside the thread', async () => {
    const { channelId, external } = await bridged([], null);
    const root = await say(external, 'Question');
    const theirs = await say(root, 'More detail');
    const threadId = await idOf(channelId, 'Question');
    const reply = await tell({ channelId, body: 'Answer', threadId });
    const posted = discord.posts.at(-1);
    const copy = `/webhooks/${external}/hook-token/messages/${posted?.id}?thread_id=${root}`;

    expect(posted?.in).toBe(root);

    await t.owner().chatMessages.edit({ id: reply.id, body: 'Better answer' });
    await settle();

    expect(posted?.content).toBe('Better answer');

    await t.owner().chatMessages.remove({ id: reply.id });
    await settle();

    expect(discord.posts).not.toContain(posted);
    expect(discord.calls.filter((call) => call.includes(copy))).toEqual([
      `PATCH ${copy}`,
      `DELETE ${copy}`,
    ]);

    const thread = await t.owner().chatMessages.thread({ id: threadId });

    await t.owner().chatMessages.remove({ id: thread.replies[0]?.id ?? '' });
    await settle();

    expect(discord.messages.has(theirs)).toBe(false);
    expect(discord.messages.has(root)).toBe(true);
  });
});
