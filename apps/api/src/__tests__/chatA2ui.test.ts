import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel } from './fakeModel';
import { settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-chat-a2ui-09';

describe('A2UI in AI employee chat', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let agent: Awaited<ReturnType<typeof teamAgent>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    agent = await teamAgent(t.owner(), 'Market Reporter');
  });

  afterAll(() => model.close());

  it('keeps valid A2UI surfaces in direct agent replies while stripping markup from notices and briefs', async () => {
    const reply = [
      'Revenue is up this week.',
      '',
      '<a2ui>',
      'surface("weekly-rev")',
      'root = Row([Stat("Revenue", "$48.2K", "+12%", "good")])',
      '</a2ui>',
    ].join('\n');

    model.script(() => ({ text: reply }));

    const direct = await t.owner().chat.openDirect({ userIds: [agent.userId] });

    await t.owner().notifications.markRead({});
    await t.owner().chatMessages.send({ channelId: direct.id, body: 'how is revenue?' });
    await settle();

    const page = await t.owner().chatMessages.list({ channelId: direct.id });

    expect(page.data[0]?.body).toBe(reply);

    const inbox = await t.owner().notifications.list({ kind: 'core.chat.agent_reply' });

    expect(inbox.data[0]?.body).toBe('Revenue is up this week.');

    const channel = (await t.owner().chat.channels({})).data.find((item) => item.id === direct.id);

    expect(channel?.lastMessage?.body).toBe('Revenue is up this week.');
  });

  it('keeps valid A2UI surfaces in scheduled AI workflow direct chat posts and sends plain notices', async () => {
    const valid = [
      'Two new leads joined today.',
      '',
      '<a2ui>',
      'surface("daily-leads")',
      'root = Column([Stat("New leads", "2", "+100%", "good")])',
      '</a2ui>',
    ].join('\n');

    model.script(() => ({ text: valid }));

    const { id } = await t.owner().automations.create({
      name: 'A2UI in chat',
      definition: {
        trigger: { kind: 'manual' },
        steps: [{ id: 'ai', type: 'ai', agentId: agent.userId, goal: 'Summarize new leads' }],
      },
    });

    await t.owner().automations.activate({ id });
    await t.owner().automations.start({ id });
    await settle();

    const [run] = (await t.owner().automations.runs({ id, limit: 5 })).data;
    const detail = await t.owner().automations.run({ runId: run?.id ?? '' });

    expect(detail.run.status).toBe('succeeded');

    const { channelId, messageId } = z
      .object({ channelId: z.string(), messageId: z.string() })
      .parse(detail.steps.find((step) => step.stepId === 'ai')?.output);

    const posted = (await t.owner().chatMessages.list({ channelId })).data.find(
      (message) => message.id === messageId,
    );

    expect(posted?.body).toBe(valid);

    const notices = (await t.owner().notifications.list({ kind: 'core.automation.finished' })).data;

    expect(notices.find((item) => item.entityId === id)?.body).toBe('Two new leads joined today.');

    const channels = await t.owner().chat.channels({});
    const direct = channels.data.find((channel) => channel.id === channelId);

    expect(direct?.lastMessage?.body).toBe('Two new leads joined today.');
  });
});
