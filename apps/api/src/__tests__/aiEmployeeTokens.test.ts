import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps } from './fakeModel';
import { settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0072';

describe("an AI employee's monthly tokens", { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let agent: Awaited<ReturnType<typeof teamAgent>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '1',
      scopes: ['activities:write', 'events:write'],
      timelines: [{ type: 'hr.employee', label: 'Employee' }],
    });
    agent = await teamAgent(t.owner(), 'Counter');
  });

  afterAll(() => model.close());

  const assign = (recordId: string) =>
    t.hr().events.publish({
      events: [
        {
          type: 'hr.employee.assigned',
          entityType: 'hr.employee',
          entityId: recordId,
          actorUserId: t.ids.owner,
          notify: { userIds: [agent.userId], title: 'Count', assigns: true },
        },
      ],
    });

  it('counts what each run used, and starts nothing past its limit, telling its maker once', async () => {
    model.script(
      inSteps({
        tool: 'finishWork',
        input: { outcome: 'done', summary: 'Counted.' },
        tokens: { prompt: 700, completion: 300 },
      }),
    );

    await assign('emp-41');
    await settle();

    expect(await t.owner().agents.get({ id: agent.id })).toMatchObject({ usedThisMonth: 1000 });

    await t.owner().agents.update({ id: agent.id, monthlyTokenLimit: 1000 });

    const chats = model.chats().length;

    await assign('emp-42');
    await assign('emp-43');
    await settle();

    expect(model.chats()).toHaveLength(chats);
    expect(
      await t.owner().assistantWorks.get({ recordType: 'hr.employee', recordId: 'emp-43' }),
    ).toMatchObject({ status: 'blocked', result: 'Counter reached its monthly token limit' });

    const { data } = await t.owner().notifications.list({ kind: 'core.assistant.limit' });

    expect(data).toHaveLength(1);
    await expect(
      t.owner().agents.update({ id: agent.id, monthlyTokenLimit: 0 }),
    ).rejects.toMatchObject({ status: 400 });
    expect(await t.other().agents.list()).toMatchObject({ data: [] });
  });

  it('tells its maker on the run that reaches the limit, and counts and stops tries too', async () => {
    const reacher = await teamAgent(t.owner(), 'Reacher');

    await t.owner().agents.update({ id: reacher.id, monthlyTokenLimit: 500 });
    model.script(() => ({ text: 'Hi there', tokens: { prompt: 400, completion: 200 } }));

    await t.owner().agents.try({ id: reacher.id, text: 'Hi' });

    expect(await t.owner().agents.get({ id: reacher.id })).toMatchObject({ usedThisMonth: 600 });

    const { data } = await t.owner().notifications.list({ kind: 'core.assistant.limit' });

    expect(data.filter((entry) => entry.title.startsWith('Reacher'))).toHaveLength(1);
    await expect(t.owner().agents.try({ id: reacher.id, text: 'Again' })).rejects.toMatchObject({
      status: 400,
      code: 'LIMIT_EXCEEDED',
    });
  });
});
