import { assistantThreads } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { adminDb, useTestDatabase } from './db';
import { BOT, useDiscordBridge } from './discordBridge';
import { connectProvider, fakeModel, inSteps } from './fakeModel';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-discord-agent-tests';
const TABLE = 'Month,Revenue\nMay,9';

describe('AI employees over a Discord bridge', { timeout: 180_000 }, () => {
  useTestDatabase();

  const { t, discord, gateway, bridged, say, messages, idOf, replies } = useDiscordBridge();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let opsDesk: Awaited<ReturnType<typeof teamAgent>>;
  let aria: Awaited<ReturnType<typeof teamAgent>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    opsDesk = await teamAgent(t.owner(), 'Ops desk');
    aria = await teamAgent(t.owner(), 'Aria Chen');
  });

  afterAll(() => model.close());

  const threadsAsked = () => discord.calls.filter((call) => call.endsWith('/threads')).length;

  it('answers in the Discord channel when named there, opening no thread', async () => {
    model.script(() => ({ text: 'All shipped.' }));

    const { channelId, external } = await bridged([t.ids.member, opsDesk.userId], t.ids.member);
    const made = threadsAsked();

    await say(external, '@Ops desk is it shipped?');

    expect(discord.posts.at(-1)).toMatchObject({
      in: external,
      username: 'Ops desk',
      content: 'All shipped.',
    });
    expect(threadsAsked()).toBe(made);
    expect(await messages(channelId)).toMatchObject([
      { userId: opsDesk.userId, threadId: null, body: 'All shipped.' },
      { source: 'discord', replyCount: 0 },
    ]);
  });

  it('answers in the thread of a Discord reply that names it, with its files', async () => {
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

    const { channelId, external } = await bridged([t.ids.member, opsDesk.userId], t.ids.member);
    const root = await say(external, 'Revenue\nfor the board');

    await say(external, '@Ops desk send it to me', { replyTo: root });

    const answer = discord.posts.at(-1);

    expect(discord.threads.get(root)).toEqual({ parent: external, name: 'Revenue for the board' });
    expect(answer).toMatchObject({
      in: root,
      username: 'Ops desk',
      content: 'Here is the revenue.',
    });
    expect(answer?.files.map((file) => [file.name, file.type])).toEqual([
      ['Revenue-by-month.csv', 'text/csv'],
    ]);
    expect(await answer?.files[0]?.text()).toBe(TABLE);

    const made = threadsAsked();

    model.script(() => ({ text: 'June is not in yet.' }));
    await say(root, '@Ops desk and June?');

    expect(discord.posts.at(-1)).toMatchObject({ in: root, content: 'June is not in yet.' });
    expect(threadsAsked()).toBe(made);

    const rootId = await idOf(channelId, 'Revenue\nfor the board');

    expect(await replies(rootId)).toEqual([
      '@Ops desk send it to me',
      'Here is the revenue.',
      '@Ops desk and June?',
      'June is not in yet.',
    ]);

    const runs = await adminDb()
      .select({ rootId: assistantThreads.chatRootMessageId })
      .from(assistantThreads)
      .where(eq(assistantThreads.chatChannelId, channelId));

    expect(runs).toEqual([{ rootId }]);
  });

  it('answers in a Discord thread older than the bridge when first named there', async () => {
    model.script(() => ({ text: 'On Friday.' }));

    const { channelId, external } = await bridged([t.ids.member, opsDesk.userId], t.ids.member);
    const old = discord.nextId();

    discord.threads.set(old, { parent: external, name: 'Old plans' });
    gateway.dispatch('THREAD_CREATE', { id: old, parent_id: external });
    await say(old, '@Ops desk when?');

    expect(discord.posts.at(-1)).toMatchObject({ in: old, content: 'On Friday.' });
    expect((await messages(channelId)).map((message) => message.body)).toEqual(['@Ops desk when?']);
    expect(await replies(await idOf(channelId, '@Ops desk when?'))).toEqual(['On Friday.']);
  });

  it('quotes in the channel when the bot may not make a thread for its answer', async () => {
    model.script(() => ({ text: 'Yes.' }));

    const { external } = await bridged([t.ids.member, opsDesk.userId], t.ids.member);

    discord.withoutThreads.add(external);

    const root = await say(external, 'Release 4.0');

    await say(external, '@Ops desk is it out?', { replyTo: root });

    expect(discord.posts.at(-1)).toMatchObject({ in: external, content: '> Release 4.0\nYes.' });
  });

  it('asks the only employee when the bot is mentioned, or lists them when there are several', async () => {
    model.script(() => ({ text: 'All green.' }));

    const single = await bridged([t.ids.member, opsDesk.userId], t.ids.member);

    await say(single.external, '<@900> status?', { mentions: [BOT] });

    expect(discord.posts.at(-1)).toMatchObject({
      in: single.external,
      username: 'Ops desk',
      content: 'All green.',
    });

    const listed =
      /^Mention an AI employee by name: (@Ops desk, @Aria Chen|@Aria Chen, @Ops desk)$/;

    const several = await bridged([t.ids.member, opsDesk.userId, aria.userId], t.ids.member);
    const calls = model.chats().length;
    const which = await say(several.external, '<@900> status?', { mentions: [BOT] });

    expect(discord.posts.at(-1)?.in).toBe(several.external);
    expect(discord.posts.at(-1)?.content).toMatch(listed);
    expect(discord.threads.has(which)).toBe(false);

    discord.threads.set(which, { parent: several.external, name: 'Status' });
    gateway.dispatch('THREAD_CREATE', { id: which, parent_id: several.external });
    await say(which, '<@900> and here?', { mentions: [BOT] });

    expect(discord.posts.at(-1)?.in).toBe(which);
    expect(discord.posts.at(-1)?.content).toMatch(listed);
    expect(model.chats().length).toBe(calls);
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
});
