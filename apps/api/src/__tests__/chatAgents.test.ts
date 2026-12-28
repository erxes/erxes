import { CHAT_NOTIFIED_EVENT } from '@erxes/core-contract';
import { events } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { loggedEmails } from '~/modules/email/email';
import { adminDb, useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps, userTextOf } from './fakeModel';
import { settle } from './settle';
import { type CoreClient, useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-chat-tests-07';
const hasEmail = (text: string) => loggedEmails.some((mail) => mail.text.includes(text));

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

  it('notifies in erxes without emailing by default for direct and group agent replies', async () => {
    const direct = await t.owner().chat.openDirect({ userIds: [agent.userId] });

    const appEventsFor = (messageId: string) =>
      adminDb()
        .select({ payload: events.payload })
        .from(events)
        .where(
          and(
            eq(events.orgId, t.ids.org),
            eq(events.type, CHAT_NOTIFIED_EVENT),
            eq(events.entityId, messageId),
          ),
        );

    await t.owner().notifications.markRead({});
    model.script(() => ({ text: 'Rooms 201 and 204 are ready.' }));
    await t.owner().chatMessages.send({ channelId: direct.id, body: 'room status?' });
    await settle();

    const replyId = (await t.owner().chatMessages.list({ channelId: direct.id })).data[0]?.id ?? '';
    const directInbox = await t.owner().notifications.list({ kind: 'core.chat.agent_reply' });

    expect(directInbox.data[0]).toMatchObject({
      title: 'Ops desk sent you a message',
      body: 'Rooms 201 and 204 are ready.',
      link: `/chat/${direct.id}`,
    });
    expect(hasEmail('Rooms 201 and 204 are ready.')).toBe(false);
    expect(await appEventsFor(replyId)).toMatchObject([
      { payload: { kind: 'direct', userIds: [t.ids.owner], channelId: direct.id } },
    ]);

    const group = await t
      .owner()
      .chat.createGroup({ name: 'Front desk', userIds: [t.ids.member, agent.userId] });

    model.script(() => ({ text: 'Group check-in count is 14.' }));
    await t.owner().chatMessages.send({
      channelId: group.id,
      body: '@Ops desk count?',
      mentions: [agent.userId],
    });
    await settle();

    const groupInbox = await t.member().notifications.list({ kind: 'core.chat.agent_reply' });
    expect(groupInbox.data[0]).toMatchObject({
      body: 'Group check-in count is 14.',
      link: `/chat/${group.id}`,
    });
    expect(hasEmail('Group check-in count is 14.')).toBe(false);

    // Human DMs keep core.chat.direct and still email by default.
    const humanDm = await t.member().chat.openDirect({ userIds: [t.ids.owner] });
    await t.member().chatMessages.send({ channelId: humanDm.id, body: 'Human ping needs email.' });
    await settle();
    expect(
      (await t.owner().notifications.list({ kind: 'core.chat.direct' })).data[0],
    ).toMatchObject({ body: 'Human ping needs email.' });
    expect(hasEmail('Human ping needs email.')).toBe(true);

    // Members can still opt into email or mute agent chat replies via the replies group.
    try {
      await t.owner().notifications.markRead({});
      await t.owner().notifications.updateSettings({ groups: { replies: 'email' } });
      model.script(() => ({ text: 'Opted-in agent email reply.' }));
      await t.owner().chatMessages.send({ channelId: direct.id, body: 'email me this one' });
      await settle();
      expect(hasEmail('Opted-in agent email reply.')).toBe(true);

      await t.owner().notifications.updateSettings({ groups: { replies: 'off' } });
      model.script(() => ({ text: 'Muted agent reply.' }));
      await t.owner().chatMessages.send({ channelId: direct.id, body: 'quiet now' });
      await settle();

      const mutedId =
        (await t.owner().chatMessages.list({ channelId: direct.id })).data[0]?.id ?? '';

      const afterMute = (await t.owner().notifications.list({ kind: 'core.chat.agent_reply' }))
        .data;

      expect(afterMute.some((item) => item.body === 'Muted agent reply.')).toBe(false);
      expect(hasEmail('Muted agent reply.')).toBe(false);
      expect(await appEventsFor(mutedId)).toEqual([]);
    } finally {
      await t.owner().notifications.updateSettings({ groups: { replies: 'inbox' } });
    }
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
