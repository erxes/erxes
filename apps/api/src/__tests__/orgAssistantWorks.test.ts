import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { useTestDatabase } from './db';
import {
  type ChatRequest,
  connectProvider,
  fakeModel,
  inSteps,
  type Script,
  userTextOf,
} from './fakeModel';
import { settle } from './settle';
import { type CoreClient, useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0043';

const agentIdOf = async (api: CoreClient) => {
  const { data } = await api.users.list({ kind: 'agent', limit: 10 });

  return data[0]?.id ?? '';
};

const workOn = (api: CoreClient, recordId: string) =>
  api.assistantWorks.get({ recordType: 'hr.employee', recordId });

const answered = (request: ChatRequest) => userTextOf(request).includes(' answered "');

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

  const assign = async (recordId: string, to?: string[], by: string | null = t.ids.owner) =>
    t.hr().events.publish({
      events: [
        {
          type: 'hr.employee.assigned',
          entityType: 'hr.employee',
          entityId: recordId,
          actorUserId: by ?? undefined,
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
    await t.owner().users.update({ id: t.ids.owner, fullName: 'Oyun Bat' });
    await t.owner().users.update({ id: await agentIdOf(t.owner()), role: 'admin' });

    await assign('emp-1');
    await settle();

    expect(userTextOf(model.chats().find((chat) => userTextOf(chat).includes('emp-1')))).toContain(
      'You were assigned the hr.employee emp-1 "Onboard Bat"',
    );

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
    const asked = await workOn(t.owner(), 'emp-1');

    const thread = (await t.owner().assistant.threads({})).data.find(
      (row) => row.id === asked?.threadId,
    );

    expect(thread).toMatchObject({ title: 'Onboard Bat' });
    expect(seenByMember).toMatchObject({ canAnswer: false, threadId: null });
    await expect(
      t.owner().assistantWorks.answer({ id: seenByMember?.id ?? '', option: 'Later' }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT', message: 'Pick one of: Close, Keep' });
    await expect(
      t.owner().assistantWorks.answer({ id: 'no-such-work', option: 'Close' }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      t.member().assistantWorks.answer({ id: seenByMember?.id ?? '', option: 'Close' }),
    ).rejects.toMatchObject({ status: 403 });

    await t.owner().assistantWorks.answer({ id: seenByMember?.id ?? '', option: 'Close' });
    await settle();

    expect(userTextOf(model.chats().at(-1))).toBe('Oyun Bat answered "Close the task?": Close');
    expect(await workOn(t.owner(), 'emp-1')).toMatchObject({
      status: 'done',
      result: 'Closed the task.',
      question: null,
      canAnswer: false,
      hidden: false,
    });
    expect(await workOn(t.member(), 'emp-1')).toMatchObject({ result: null, hidden: true });
    await expect(
      t.owner().assistantWorks.answer({ id: seenByMember?.id ?? '', option: 'Close' }),
    ).rejects.toMatchObject({ code: 'NOT_ALLOWED' });

    const { data } = await t.owner().notifications.list({ kind: 'core.assistant.work' });

    expect(data).toMatchObject([
      {
        title: 'The org assistant finished on Onboard Bat',
        body: 'Closed the task.',
        data: { record: 'Onboard Bat', context: 'done' },
      },
      {
        title: 'The org assistant needs you on Onboard Bat',
        body: 'Close the task?',
        data: { record: 'Onboard Bat', context: 'needs_you' },
      },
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

  it('stops when asked, and says whether there was work to stop', async () => {
    model.script(plan);

    await assign('emp-6');
    await settle();

    expect(
      await t.member().assistantWorks.stop({ recordType: 'hr.employee', recordId: 'emp-6' }),
    ).toEqual({ stopped: true });
    expect(await workOn(t.owner(), 'emp-6')).toMatchObject({ status: 'stopped' });
    expect(
      await t.member().assistantWorks.stop({ recordType: 'hr.employee', recordId: 'emp-6' }),
    ).toEqual({ stopped: false });
  });

  it('starts no work when no member assigned it, and still tells the other assignees', async () => {
    const told = async () =>
      (await t.member().notifications.list({ kind: 'hr.employee.assigned' })).data.length;

    const before = await told();

    await assign('emp-7', [await agentIdOf(t.owner()), t.ids.member], null);
    await settle();

    expect(await workOn(t.owner(), 'emp-7')).toBeNull();
    expect(await told()).toBe(before + 1);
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
