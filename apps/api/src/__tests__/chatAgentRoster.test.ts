import { assistantThreads, withOrg } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { CHAT_AGENT_QUEUE } from '~/modules/chat/names';
import { enqueueJobs } from '~/modules/jobs/jobs';
import { adminDb, testDatabaseUrl, useTestDatabase } from './db';
import { connectProvider, fakeModel, textOf } from './fakeModel';
import { settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-chat-roster-tests';

describe('which AI employees answer in a channel', { timeout: 180_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let agent: Awaited<ReturnType<typeof teamAgent>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    agent = await teamAgent(t.owner(), 'Ops desk');
  });

  afterAll(() => model.close());

  const repliesTo = async (id: string) =>
    (await t.owner().chatMessages.thread({ id })).replies.filter(
      (reply) => reply.person?.kind === 'agent',
    );

  const ask = (channelId: string, mentions: string[], threadId?: string) =>
    t.owner().chatMessages.send({ channelId, threadId, body: '@Ops desk status?', mentions });

  it('answers only once it is in the channel, and the channel lists it', async () => {
    model.script(() => ({ text: 'All green.' }));

    const channel = await t.owner().chat.create({ name: 'ops', memberIds: [t.ids.member] });
    const calls = model.chats().length;

    const outside = await ask(channel.id, [agent.userId]);

    await settle();

    expect(await repliesTo(outside.id)).toEqual([]);
    expect(model.chats().length).toBe(calls);

    await t.owner().chat.addMembers({ id: channel.id, userIds: [agent.userId] });

    const inside = await ask(channel.id, [agent.userId]);

    await settle();

    expect(await repliesTo(inside.id)).toMatchObject([
      { userId: agent.userId, body: 'All green.', threadId: inside.id },
    ]);

    const seen = await t.member().chat.channel({ id: channel.id });

    expect(seen.agents).toMatchObject([{ id: agent.userId, name: 'Ops desk', kind: 'agent' }]);
  });

  it('asks the first three employees mentioned, in the order they were mentioned', async () => {
    model.script(() => ({ text: 'Here.' }));

    const team = await Promise.all(
      ['Ada', 'Bo', 'Cy', 'Di'].map((name) => teamAgent(t.owner(), name)),
    );

    const ids = team.map((member) => member.userId).toReversed();

    const channel = await t.owner().chat.create({ name: 'crowd', memberIds: ids });
    const asked = await ask(channel.id, ids);

    await settle();

    const answered = new Set((await repliesTo(asked.id)).map((reply) => reply.userId));

    expect(answered).toEqual(new Set(ids.slice(0, 3)));
  });

  it('goes on from its earlier run when mentioned again in the same thread', async () => {
    let turn = 0;

    model.script(() => {
      turn += 1;

      return { text: turn === 1 ? 'Shipping Friday.' : 'Still Friday.' };
    });

    const channel = await t.owner().chat.create({ name: 'ship', memberIds: [agent.userId] });
    const root = await ask(channel.id, [agent.userId]);

    await settle();
    await ask(channel.id, [agent.userId], root.id);
    await settle();

    const runs = await adminDb()
      .select({ id: assistantThreads.id })
      .from(assistantThreads)
      .where(
        and(
          eq(assistantThreads.chatRootMessageId, root.id),
          eq(assistantThreads.actsAs, agent.userId),
        ),
      );

    const remembered = model
      .chats()
      .at(-1)
      ?.messages.some(
        (message) =>
          message.role === 'assistant' && textOf(message.content).includes('Shipping Friday.'),
      );

    expect(runs).toHaveLength(1);
    expect(remembered).toBe(true);
    expect((await repliesTo(root.id)).map((reply) => reply.body)).toEqual([
      'Shipping Friday.',
      'Still Friday.',
    ]);
  });

  it('says it is thinking in the thread while it works', async () => {
    model.script(() => ({ text: 'Thought about it.', delayMs: 800 }));

    const listener = new Client({ connectionString: testDatabaseUrl() });
    const signals: unknown[] = [];

    await listener.connect();
    listener.on('notification', (message) => {
      const signal: unknown = JSON.parse(message.payload ?? '{}');

      signals.push(signal);
    });
    await listener.query('LISTEN core_live');

    const channel = await t.owner().chat.create({ name: 'think', memberIds: [agent.userId] });
    const asked = await ask(channel.id, [agent.userId]);

    try {
      await settle();
    } finally {
      await listener.end();
    }

    expect(signals).toContainEqual(
      expect.objectContaining({ k: 'typing', c: channel.id, w: agent.userId, h: asked.id }),
    );
  });

  it('leaves #general when removed, while members stay', async () => {
    const { data } = await t.owner().chat.channels();
    const general = data.find((channel) => channel.isDefault);

    if (!general) throw new Error('no default channel');

    await t.owner().chat.addMembers({ id: general.id, userIds: [agent.userId] });
    await t.owner().chat.removeMember({ id: general.id, userId: agent.userId });

    await expect(
      t.owner().chat.removeMember({ id: general.id, userId: t.ids.member }),
    ).rejects.toMatchObject({ status: 409, code: 'DEFAULT_CHANNEL' });

    const after = await t.owner().chat.channel({ id: general.id });

    expect(after.agents).toEqual([]);
  });

  it('posts nothing once removed, before its run or while it runs', async () => {
    const channel = await t.owner().chat.create({ name: 'leaving', memberIds: [agent.userId] });

    model.script(() => ({ text: 'Too late.' }));

    const before = await ask(channel.id, [agent.userId]);

    await t.owner().chat.removeMember({ id: channel.id, userId: agent.userId });
    await settle();

    expect(await repliesTo(before.id)).toEqual([]);

    await t.owner().chat.addMembers({ id: channel.id, userIds: [agent.userId] });

    let removing: Promise<unknown> | undefined;

    model.script(() => {
      removing ??= t.owner().chat.removeMember({ id: channel.id, userId: agent.userId });

      return { text: 'Too late.', delayMs: 1500 };
    });

    const during = await ask(channel.id, [agent.userId]);

    await settle();
    await removing;

    expect(removing).toBeDefined();
    expect(await repliesTo(during.id)).toEqual([]);
  });

  it('neither answers nor reads a private channel it is not in', async () => {
    model.script(() => ({ text: 'Peeking.' }));

    const secret = await t.owner().chat.create({
      name: 'board',
      visibility: 'private',
      memberIds: [t.ids.member],
    });

    await t.member().chatMessages.send({ channelId: secret.id, body: 'Salaries go up 5%' });

    const calls = model.chats().length;
    const asked = await ask(secret.id, [agent.userId]);

    await settle();

    expect(await repliesTo(asked.id)).toEqual([]);
    expect(
      model
        .chats()
        .slice(calls)
        .some((chat) => chat.messages.some((message) => textOf(message.content).includes('5%'))),
    ).toBe(false);
  });

  it('says a failed answer in its direct chat itself, and tells the member', async () => {
    const direct = await t.owner().chat.openDirect({ userIds: [agent.userId] });

    await t.owner().chat.updateSettings({ agentIds: [] });

    const asked = await t.owner().chatMessages.send({ channelId: direct.id, body: 'hi' });

    await t.owner().chat.updateSettings({ agentIds: null });
    await withOrg(t.ids.org, (tx) =>
      enqueueJobs(tx, [
        {
          orgId: t.ids.org,
          queue: `${CHAT_AGENT_QUEUE}.dead`,
          payload: { messageId: asked.id, agentId: agent.userId, askerId: t.ids.owner },
        },
      ]),
    );
    await settle();

    const page = await t.owner().chatMessages.list({ channelId: direct.id });

    expect(page.data[0]).toMatchObject({
      userId: agent.userId,
      threadId: null,
      body: "I couldn't answer this time. Mention me again to try once more.",
    });

    const { data } = await t.owner().notifications.list({ kind: 'core.chat.direct' });

    expect(data[0]).toMatchObject({ title: 'Ops desk sent you a message' });
  });
});
