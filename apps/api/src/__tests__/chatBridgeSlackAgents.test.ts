import { assistantThreads } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { config } from '~/config';
import { hmacSha256 } from '~/lib/crypto';
import { adminDb, useTestDatabase } from './db';
import { urlOf } from './fakeGateway';
import { connectProvider, fakeModel, inSteps } from './fakeModel';
import { settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-slack-agent-tests';
const SIGNING_SECRET = 'b2'.repeat(16);

const NAMES: Record<string, string> = { U9: 'Dana', U8: 'Bold', UBOT: 'erxes' };

interface Posted {
  channel: string;
  text: string;
  username?: string;
  thread_ts?: string;
}

const posts: Posted[] = [];

const slackAnswer = (method: string, body: URLSearchParams) => {
  if (method === 'auth.test') return { ok: true, team_id: 'T1', user_id: 'UBOT' };

  if (method === 'conversations.info') return { ok: true, channel: { id: body.get('channel') } };

  if (method === 'users.info') {
    const name = NAMES[body.get('user') ?? ''] ?? 'someone';

    return { ok: true, user: { name, profile: { display_name: name } } };
  }

  posts.push({
    channel: body.get('channel') ?? '',
    text: body.get('text') ?? '',
    username: body.get('username') ?? undefined,
    thread_ts: body.get('thread_ts') ?? undefined,
  });

  return { ok: true, ts: `100.${posts.length}`, channel: body.get('channel') };
};

describe('Slack threads and AI employees over a bridge', { timeout: 180_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let opsDesk: Awaited<ReturnType<typeof teamAgent>>;
  let aria: Awaited<ReturnType<typeof teamAgent>>;
  let connectionId = '';
  let address = '';
  let events = 0;
  let channels = 0;

  beforeAll(async () => {
    const realFetch = globalThis.fetch;

    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
      const url = urlOf(input);

      if (!url.startsWith('https://slack.com/api/')) return realFetch(input, init);

      const body = new URLSearchParams(typeof init?.body === 'string' ? init.body : '');

      return Promise.resolve(
        Response.json(slackAnswer(url.slice('https://slack.com/api/'.length), body)),
      );
    });

    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    opsDesk = await teamAgent(t.owner(), 'Ops desk');
    aria = await teamAgent(t.owner(), 'Aria Chen');
    connectionId = (
      await t.owner().integrations.connect({
        key: 'slack',
        name: 'Acme Slack',
        keys: { botToken: 'xoxb-1-2-abc', signingSecret: SIGNING_SECRET },
      })
    ).id;
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await model.close();
  });

  const bridged = async (memberIds: string[], asksAs: string | null) => {
    channels += 1;

    const external = `C${channels}`;
    const channel = await t.owner().chat.create({ name: `slack-${channels}`, memberIds });

    const bridge = await t.owner().chatBridges.create({
      channelId: channel.id,
      connectionId,
      name: external,
      externalChannelId: external,
      asksAs,
    });

    await settle();
    address = t.url(new URL(bridge.inboundUrl ?? '').pathname);

    return { channelId: channel.id, external, bridge };
  };

  const say = async (external: string, ts: string, text: string, threadTs?: string) => {
    events += 1;

    const raw = JSON.stringify({
      type: 'event_callback',
      event_id: `Ev-${events}`,
      team_id: 'T1',
      authorizations: [{ user_id: 'UBOT', is_bot: true }],
      event: { type: 'message', channel: external, user: 'U9', text, ts, thread_ts: threadTs },
    });

    const timestamp = String(Math.floor(Date.now() / 1000));

    const response = await fetch(address, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Slack-Request-Timestamp': timestamp,
        'X-Slack-Signature': `v0=${hmacSha256(SIGNING_SECRET, `v0:${timestamp}:${raw}`, 'hex')}`,
      },
      body: raw,
    });

    expect(response.status).toBe(200);
    await settle();
  };

  const messages = async (channelId: string) =>
    (await t.owner().chatMessages.list({ channelId })).data.filter(
      (message) => message.kind === 'message',
    );

  it('names people, channels and links as Slack shows them', async () => {
    const { channelId, external } = await bridged([], null);

    await say(
      external,
      '1.0',
      'Hi <@U8>, see <#C7|sales> &amp; <https://erxes.io|our site> or <https://docs.erxes.io> &lt;3 <mailto:a@acme.mn|mail us>',
    );

    expect((await messages(channelId))[0]).toMatchObject({
      body: 'Hi @Bold, see #sales & [our site](https://erxes.io) or https://docs.erxes.io <3 mail us',
      author: { name: 'Dana' },
    });
  });

  it('keeps threads across Slack and erxes, whichever side started them', async () => {
    const { channelId, external } = await bridged([], null);

    await say(external, '2.0', 'Slack root');
    await say(external, '2.1', 'Slack reply', '2.0');

    const slackRoot = (await messages(channelId)).find((message) => message.body === 'Slack root');
    const inThread = await t.owner().chatMessages.thread({ id: slackRoot?.id ?? '' });

    expect(inThread.replies).toMatchObject([{ body: 'Slack reply', threadId: slackRoot?.id }]);

    const kickoff = await t.owner().chatMessages.send({ channelId, body: 'Kickoff' });

    await settle();

    const kickoffTs = `100.${posts.length}`;

    await say(external, '2.2', 'On my way', kickoffTs);

    expect((await t.owner().chatMessages.thread({ id: kickoff.id })).replies).toMatchObject([
      { body: 'On my way', source: 'slack' },
    ]);

    await t.owner().chatMessages.send({ channelId, body: 'Great', threadId: kickoff.id });
    await settle();

    expect(posts.at(-1)).toMatchObject({ channel: external, text: 'Great', thread_ts: kickoffTs });

    await t.owner().chatMessages.send({ channelId, body: 'Noted', threadId: slackRoot?.id ?? '' });
    await settle();

    expect(posts.at(-1)).toMatchObject({ text: 'Noted', thread_ts: '2.0' });
  });

  it('keeps to a Slack thread that is older than the bridge', async () => {
    model.script(() => ({ text: 'On Friday.' }));

    const { channelId, external } = await bridged([t.ids.member, opsDesk.userId], t.ids.member);

    await say(external, '6.1', '@Ops desk when?', '6.0');

    expect(posts.at(-1)).toMatchObject({ text: 'On Friday.', thread_ts: '6.0' });

    await say(external, '6.2', 'Thanks', '6.0');

    const listed = await messages(channelId);

    expect(listed.map((message) => message.body)).toEqual(['@Ops desk when?']);

    const thread = await t.owner().chatMessages.thread({ id: listed[0]?.id ?? '' });

    expect(thread.replies.map((reply) => reply.body)).toEqual(['On Friday.', 'Thanks']);

    const sent = posts.length;

    await t.owner().chatMessages.remove({ id: listed[0]?.id ?? '' });
    await settle();

    expect(posts).toHaveLength(sent);
  });

  it('answers in the Slack channel when named there, with the bridge’s access', async () => {
    model.script(
      inSteps(
        {
          tools: [
            {
              tool: 'createArtifact',
              input: { format: 'csv', title: 'Revenue by month', content: 'Month,Revenue\nMay,9' },
            },
          ],
        },
        { text: 'Here is the revenue.' },
      ),
    );

    const { channelId, external } = await bridged([t.ids.member, opsDesk.userId], t.ids.member);

    await say(external, '3.0', '@ops desk send me revenue, mail ops@ops desk.mn');

    expect(await messages(channelId)).toMatchObject([
      { userId: opsDesk.userId, threadId: null, body: 'Here is the revenue.', mentions: [] },
      { source: 'slack', mentions: [opsDesk.userId], replyCount: 0 },
    ]);

    const answer = posts.at(-1);

    expect(answer).toMatchObject({ channel: external, username: 'Ops desk' });
    expect(answer?.thread_ts).toBeUndefined();
    expect(answer?.text).toMatch(/^Here is the revenue\.\n📎 <http.+\|Revenue by month>$/);

    const [run] = await adminDb()
      .select({ userId: assistantThreads.userId })
      .from(assistantThreads)
      .where(eq(assistantThreads.chatChannelId, channelId));

    expect(run?.userId).toBe(t.ids.member);
  });

  it('answers in the Slack thread when named there, and goes on from its earlier run', async () => {
    model.script(() => ({ text: 'Two left.' }));

    const { channelId, external } = await bridged([t.ids.member, opsDesk.userId], t.ids.member);

    await say(external, '7.0', 'Release blockers');
    await say(external, '7.1', '@Ops desk how many?', '7.0');

    expect(posts.at(-1)).toMatchObject({
      username: 'Ops desk',
      text: 'Two left.',
      thread_ts: '7.0',
    });

    model.script(() => ({ text: 'One left.' }));
    await say(external, '7.2', '@Ops desk and now?', '7.0');

    expect(posts.at(-1)).toMatchObject({ text: 'One left.', thread_ts: '7.0' });

    const [root, ...others] = await messages(channelId);

    expect(others).toEqual([]);
    expect((await t.owner().chatMessages.thread({ id: root?.id ?? '' })).replies).toMatchObject([
      { body: '@Ops desk how many?' },
      { userId: opsDesk.userId, threadId: root?.id, body: 'Two left.' },
      { body: '@Ops desk and now?' },
      { userId: opsDesk.userId, threadId: root?.id, body: 'One left.' },
    ]);

    const runs = await adminDb()
      .select({ rootId: assistantThreads.chatRootMessageId })
      .from(assistantThreads)
      .where(eq(assistantThreads.chatChannelId, channelId));

    expect(runs).toEqual([{ rootId: root?.id }]);
  });

  it('asks the only employee when the app is mentioned, or lists them when there are several', async () => {
    model.script(() => ({ text: 'All green.' }));

    const single = await bridged([t.ids.member, opsDesk.userId], t.ids.member);

    await say(single.external, '4.0', '<@UBOT> status?');

    expect(posts.at(-1)).toMatchObject({ username: 'Ops desk', text: 'All green.' });
    expect(posts.at(-1)?.thread_ts).toBeUndefined();

    const short = await teamAgent(t.owner(), 'Aria');
    const several = await bridged([t.ids.member, short.userId, aria.userId], t.ids.member);
    const calls = model.chats().length;

    const listed = /^Mention an AI employee by name: (@Aria, @Aria Chen|@Aria Chen, @Aria)$/;

    await say(several.external, '4.1', '<@UBOT> status?');

    expect(posts.at(-1)?.channel).toBe(several.external);
    expect(posts.at(-1)?.text).toMatch(listed);
    expect(posts.at(-1)?.thread_ts).toBeUndefined();

    await say(several.external, '4.2', '<@UBOT> and here?', '4.1');

    expect(posts.at(-1)?.text).toMatch(listed);
    expect(posts.at(-1)?.thread_ts).toBe('4.1');

    await say(several.external, '4.4', '<@UBOT> and in this old one?', '4.3');

    expect(posts.at(-1)?.text).toMatch(listed);
    expect(posts.at(-1)?.thread_ts).toBe('4.3');
    expect(model.chats().length).toBe(calls);

    await say(several.external, '4.5', 'thanks @ARIA CHEN!');

    const [answer, asked] = await messages(several.channelId);

    expect(asked).toMatchObject({ body: 'thanks @ARIA CHEN!', mentions: [aria.userId] });
    expect(answer).toMatchObject({ userId: aria.userId, threadId: null });
    expect(posts.at(-1)).toMatchObject({ username: 'Aria Chen', text: 'All green.' });
    expect(posts.at(-1)?.thread_ts).toBeUndefined();
  });

  it('stays quiet without a sponsor in the channel, or for an employee outside it', async () => {
    model.script(() => ({ text: 'Should not happen.' }));

    const calls = model.chats().length;
    const off = await bridged([opsDesk.userId], null);

    await say(off.external, '5.0', '@Ops desk hello');

    const outsider = await bridged([t.ids.member, opsDesk.userId], t.ids.member);

    await say(outsider.external, '5.1', '@Aria Chen hello, or write to dana@ops desk');

    await t.owner().chat.removeMember({ id: outsider.channelId, userId: t.ids.member });
    await say(outsider.external, '5.2', '@Ops desk hello');

    expect(model.chats().length).toBe(calls);
    expect((await messages(off.channelId)).map((message) => message.mentions)).toEqual([
      [opsDesk.userId],
    ]);
    expect((await messages(outsider.channelId)).map((message) => message.mentions)).toEqual([
      [opsDesk.userId],
      [],
    ]);
  });
});
