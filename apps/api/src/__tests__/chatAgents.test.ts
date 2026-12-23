import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps, userTextOf } from './fakeModel';
import { settle } from './settle';
import { type CoreClient, useTwoOrgs } from './support';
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

  it('answers a channel mention inline, with the conversation as context', async () => {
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

    const page = await t.member().chatMessages.list({ channelId: channel.id });
    expect(page.data[0]).toMatchObject({
      userId: agent.userId,
      body: 'The release is on **Friday**.',
      person: { kind: 'agent', name: 'Ops desk' },
      threadId: null,
      mentions: [],
    });
    expect(page.data[1]).toMatchObject({ id: asked.id, replyCount: 0 });
    expect(userTextOf(model.chats().at(-1))).toContain('We froze the branch today');

    const { data } = await t.owner().notifications.list({ kind: 'core.chat.mentioned' });
    expect(data).toEqual([]);
  });

  it('respects membership, role limits, posting restrictions and removal before a queued reply', async () => {
    const api = t.owner();
    const ids = [agent.userId];
    const restricted = { allowedRoles: ['admin'] };
    await expect(
      api.chat.create({ name: 'invalid', memberIds: ids, ...restricted }),
    ).rejects.toMatchObject({ code: 'NOT_ALLOWED' });
    const limited = await api.chat.create({ name: 'limited', ...restricted });
    await expect(api.chat.addMembers({ id: limited.id, userIds: ids })).rejects.toMatchObject({
      code: 'NOT_ALLOWED',
    });
    const room = await api.chat.create({ name: 'private', visibility: 'private' });

    const ask = () =>
      api.chatMessages.send({ channelId: room.id, body: '@Ops desk status?', mentions: ids });

    const before = model.chats().length;
    await ask();
    await settle();
    await api.chat.addMembers({ id: room.id, userIds: ids });
    await ask();
    await api.chat.removeMember({ id: room.id, userId: agent.userId });
    await settle();
    await api.chat.update({ id: room.id, posting: 'admins' });
    await api.chat.addMembers({ id: room.id, userIds: ids });
    await ask();
    await settle();
    expect(model.chats()).toHaveLength(before);
    await api.chat.updateMember({ id: room.id, userId: agent.userId, role: 'admin' });
    await ask();
    await settle();
    expect((await api.chatMessages.list({ channelId: room.id })).data[0]?.userId).toBe(
      agent.userId,
    );
  });

  it('uses the current team role when a queued mention needs permission to post', async () => {
    const api = t.owner();
    const publisher = await api.roles.create({ name: 'Publisher', permissions: ['chat.manage'] });
    const colleague = await teamAgent(api, 'News desk');
    const role = (key: string) => api.users.update({ id: colleague.userId, role: key });

    const room = await api.chat.create({
      name: 'announcements',
      posting: 'admins',
      memberIds: [colleague.userId],
    });

    const ask = () =>
      api.chatMessages.send({
        channelId: room.id,
        body: '@News desk update?',
        mentions: [colleague.userId],
      });

    const before = model.chats().length;
    await role(publisher.key);
    await ask();
    await role('member');
    await settle();
    expect(model.chats()).toHaveLength(before);

    model.script(() => ({ text: 'Ready to publish.' }));
    await role(publisher.key);
    await ask();
    await settle();
    expect((await api.chatMessages.list({ channelId: room.id })).data[0]).toMatchObject({
      userId: colleague.userId,
      threadId: null,
      body: 'Ready to publish.',
    });
  });

  it('attaches the files it makes to its answer, for everyone in the conversation', async () => {
    const table = 'Month,Revenue\nJanuary,120\nFebruary,135';

    model.script(
      inSteps(
        {
          tools: [
            {
              tool: 'createArtifact',
              input: {
                format: 'csv',
                title: 'Revenue by month',
                description: 'What came in each month of 2026',
                content: table,
              },
            },
          ],
        },
        { text: 'Revenue by month is attached.' },
      ),
    );

    const channel = await t
      .owner()
      .chat.create({ name: 'finance', posting: 'admins', memberIds: [t.ids.member, agent.userId] });

    const asked = await t
      .owner()
      .chatMessages.send({ channelId: channel.id, body: 'Finance reports' });

    await t.member().chatMessages.send({
      channelId: channel.id,
      threadId: asked.id,
      body: '@Ops desk make me a revenue table',
      mentions: [agent.userId],
    });

    await settle();

    const thread = await t.member().chatMessages.thread({ id: asked.id });

    expect(thread.replies).toMatchObject([
      { userId: t.ids.member },
      {
        threadId: asked.id,
        userId: agent.userId,
        body: 'Revenue by month is attached.',
        artifacts: [
          {
            format: 'csv',
            title: 'Revenue by month',
            description: 'What came in each month of 2026',
            filename: 'Revenue-by-month.csv',
            content: table,
          },
        ],
      },
    ]);

    expect(userTextOf(model.chats().at(-1))).toContain('createArtifact');

    // Kept among its files for whoever asked; the others have it in the conversation.
    const filesOf = async (api: CoreClient) =>
      (await api.assistant.files({ actsAs: agent.userId })).data;

    const [kept, ...others] = await filesOf(t.member());

    expect(others).toEqual([]);
    expect(kept).toMatchObject({
      path: 'artifacts/Revenue-by-month.csv',
      contentType: 'text/csv',
      summary: 'What came in each month of 2026',
    });
    expect(await t.member().assistant.fileContent({ id: kept?.id ?? '' })).toMatchObject({
      previewable: true,
      text: table,
    });
    expect(await filesOf(t.owner())).toEqual([]);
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
