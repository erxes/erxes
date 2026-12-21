import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps, userTextOf } from './fakeModel';
import { settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-chat-tests-07';

describe('AI employees in team chat', { timeout: 120_000 }, () => {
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

  it('answers in the thread of the message that mentions it, with the conversation as context', async () => {
    model.script(() => ({ text: 'The release is on **Friday**.' }));

    const channel = await t
      .owner()
      .chat.create({ name: 'releases', memberIds: [t.ids.member, agent.userId] });

    await t
      .member()
      .chatMessages.send({ channelId: channel.id, body: 'We froze the branch today' });

    const asked = await t.owner().chatMessages.send({
      channelId: channel.id,
      body: '@Ops desk when do we release?',
      mentions: [agent.userId],
    });

    await settle();

    const thread = await t.owner().chatMessages.thread({ id: asked.id });

    expect(thread.replies).toMatchObject([
      {
        userId: agent.userId,
        body: 'The release is on **Friday**.',
        person: { kind: 'agent', name: 'Ops desk' },
        mentions: [t.ids.owner],
      },
    ]);

    expect(userTextOf(model.chats().at(-1))).toContain('We froze the branch today');

    const { data } = await t.owner().notifications.list({ kind: 'core.chat.mentioned' });

    expect(data[0]).toMatchObject({ title: 'Ops desk mentioned you in #releases' });
  });

  it('attaches the files it makes to its answer, for everyone in the conversation', async () => {
    const table = 'Month,Revenue\nJanuary,120\nFebruary,135';

    model.script(
      inSteps(
        {
          tools: [
            {
              tool: 'createArtifact',
              input: { format: 'csv', title: 'Revenue by month', content: table },
            },
          ],
        },
        { text: 'Revenue by month is attached.' },
      ),
    );

    const channel = await t
      .owner()
      .chat.create({ name: 'finance', memberIds: [t.ids.member, agent.userId] });

    const asked = await t.owner().chatMessages.send({
      channelId: channel.id,
      body: '@Ops desk make me a revenue table',
      mentions: [agent.userId],
    });

    await settle();

    const thread = await t.member().chatMessages.thread({ id: asked.id });

    expect(thread.replies).toMatchObject([
      {
        userId: agent.userId,
        body: 'Revenue by month is attached.',
        artifacts: [
          {
            format: 'csv',
            title: 'Revenue by month',
            filename: 'Revenue-by-month.csv',
            content: table,
          },
        ],
      },
    ]);

    expect(userTextOf(model.chats().at(-1))).toContain('createArtifact');
  });

  it('answers every message in its direct conversation, in the conversation itself', async () => {
    model.script(() => ({ text: 'Hello! How can I help?' }));

    const direct = await t.owner().chat.openDirect({ userIds: [agent.userId] });

    await t.owner().chatMessages.send({ channelId: direct.id, body: 'hi' });
    await settle();

    const page = await t.owner().chatMessages.list({ channelId: direct.id });

    expect(page.data.map((message) => [message.userId, message.body])).toEqual([
      [agent.userId, 'Hello! How can I help?'],
      [t.ids.owner, 'hi'],
    ]);
  });

  it('stays quiet once Settings › Chat leaves it out, and answers again once let back in', async () => {
    model.script(() => ({ text: 'Back again.' }));

    const direct = await t.owner().chat.openDirect({ userIds: [agent.userId] });

    const asked = () =>
      t.owner().chatMessages.send({ channelId: direct.id, body: 'are you there?' });

    const answers = async () =>
      (await t.owner().chatMessages.list({ channelId: direct.id })).data.filter(
        (message) => message.userId === agent.userId,
      ).length;

    const before = await answers();

    await t.owner().chat.updateSettings({ agentIds: [] });
    await asked();
    await settle();

    expect(await answers()).toBe(before);

    await t.owner().chat.updateSettings({ agentIds: null });
    await asked();
    await settle();

    expect(await answers()).toBe(before + 1);
  });
});
