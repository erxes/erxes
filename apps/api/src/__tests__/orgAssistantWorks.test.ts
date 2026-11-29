import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { useTestDatabase } from './db';
import { type ChatRequest, connectProvider, fakeModel, inSteps, type Script } from './fakeModel';
import { settle } from './settle';
import { type CoreClient, useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0043';

const agentIdOf = async (api: CoreClient) => {
  const { data } = await api.users.list({ kind: 'agent', limit: 10 });

  return data[0]?.id ?? '';
};

const workOn = (api: CoreClient, recordId: string) =>
  api.assistantWorks.get({ recordType: 'hr.employee', recordId });

const answered = (request: ChatRequest) =>
  JSON.stringify(request.messages.filter((message) => message.role === 'user').at(-1)).includes(
    'answered',
  );

const plan: Script = (request) =>
  answered(request)
    ? { text: 'Closed the task.' }
    : inSteps(
        {
          tool: 'reportSteps',
          input: {
            steps: [
              { title: 'Read the task', done: true },
              { title: 'Close it', done: false },
            ],
          },
        },
        {
          tool: 'askTeam',
          input: {
            text: 'Close the task?',
            options: ['Close', 'Keep'],
            permission: 'automations.manage',
          },
        },
      )(request);

describe('assigning a record to the org assistant', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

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
  });

  afterAll(() => model.close());

  const assign = async (recordId: string, to?: string[]) =>
    t.hr().events.publish({
      events: [
        {
          type: 'hr.employee.assigned',
          entityType: 'hr.employee',
          entityId: recordId,
          actorUserId: t.ids.owner,
          notify: {
            userIds: to ?? [await agentIdOf(t.owner())],
            title: 'Onboard Bat is assigned to you',
            assigns: true,
            recordName: 'Onboard Bat',
          },
        },
      ],
    });

  it('works it, asks the team, and goes on with whoever may answer', async () => {
    model.script(plan);

    await assign('emp-1');
    await settle();

    expect(await workOn(t.owner(), 'emp-1')).toMatchObject({
      status: 'needs_you',
      steps: [
        { title: 'Read the task', done: true },
        { title: 'Close it', done: false },
      ],
      question: { text: 'Close the task?', options: ['Close', 'Keep'] },
      canAnswer: true,
    });

    const seenByMember = await workOn(t.member(), 'emp-1');

    expect(seenByMember?.canAnswer).toBe(false);
    await expect(
      t.member().assistantWorks.answer({ id: seenByMember?.id ?? '', option: 'Close' }),
    ).rejects.toMatchObject({ status: 403 });

    await t.owner().assistantWorks.answer({ id: seenByMember?.id ?? '', option: 'Close' });
    await settle();

    expect(await workOn(t.owner(), 'emp-1')).toMatchObject({
      status: 'done',
      result: 'Closed the task.',
      question: null,
    });

    const { data } = await t.owner().notifications.list({ kind: 'core.assistant.work' });

    expect(data.map((notification) => notification.title)).toEqual([
      'The org assistant finished on Onboard Bat',
      'The org assistant needs you on Onboard Bat',
    ]);
  });

  it('keeps one open work per record, and stops when it is unassigned or someone else gets it', async () => {
    model.script(plan);

    await assign('emp-2');
    await settle();
    await assign('emp-2');
    await settle();

    expect(await workOn(t.owner(), 'emp-2')).toMatchObject({ status: 'needs_you' });

    await assign('emp-2', []);
    await settle();

    expect(await workOn(t.owner(), 'emp-2')).toMatchObject({ status: 'stopped', question: null });

    await assign('emp-4');
    await settle();
    await assign('emp-4', [t.ids.member]);
    await settle();

    expect(await workOn(t.owner(), 'emp-4')).toMatchObject({ status: 'stopped' });

    await assign('emp-5', [t.ids.owner]);
    await settle();

    expect(await t.owner().notifications.list({ kind: 'hr.employee.assigned' })).toMatchObject({
      data: [],
    });
  });

  it('is blocked, saying who lacks what, when its role can’t see the record', async () => {
    const agentId = await agentIdOf(t.owner());

    const role = await t.owner().roles.create({
      name: 'Nothing on HR',
      permissions: ['automations.view'],
    });

    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '1',
      scopes: ['activities:write', 'events:write'],
      timelines: [{ type: 'hr.employee', label: 'Employee', permission: 'hr.employee.view' }],
      permissions: [{ action: 'hr.employee.view', label: 'See employees' }],
    });
    await t.owner().users.update({ id: agentId, role: role.key });

    await assign('emp-3');
    await settle();

    expect(await workOn(t.owner(), 'emp-3')).toMatchObject({
      status: 'blocked',
      result: "The org assistant's role doesn't allow hr.employee.view",
      denied: { permission: 'hr.employee.view', lacking: 'agent' },
    });
  });
});
