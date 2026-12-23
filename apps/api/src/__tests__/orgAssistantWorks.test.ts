import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { useTestDatabase } from './db';
import {
  type ChatRequest,
  connectProvider,
  fakeModel,
  inSteps,
  lastToolResult,
  type Script,
  systemOf,
  userTextOf,
} from './fakeModel';
import { settle } from './settle';
import { type CoreClient, useTwoOrgs } from './support';
import { giveEmployeeRole, teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0043';

const workOn = (api: CoreClient, recordId: string) =>
  api.assistantWorks.get({ recordType: 'hr.employee', recordId });

const answered = (request: ChatRequest) => userTextOf(request).includes(' answered "');

const finish =
  (outcome: 'done' | 'partly' | 'not_done', summary: string): Script =>
  () => ({
    tool: 'finishWork',
    input: { outcome, summary },
  });

const closed = finish('done', 'Closed the task.');

const asking =
  (permission?: string, onAnswer = closed): Script =>
  (request) =>
    answered(request)
      ? onAnswer(request)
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
              permission,
            },
          },
        )(request);

const plan = asking('automations.manage');

describe('assigning a record to an agent in the team', { timeout: 120_000 }, () => {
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
    agent = await teamAgent(t.owner(), 'Onboarder');
    await giveEmployeeRole(t.owner(), agent.userId, ['contacts.view', 'automations.view']);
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
            userIds: to ?? [agent.userId],
            title: 'Onboard Bat is assigned to you',
            assigns: true,
            recordName: 'Onboard Bat',
          },
        },
      ],
    });

  const toldMember = async () =>
    (await t.member().notifications.list({ kind: 'hr.employee.assigned' })).data.length;

  it('works it, asks the team, and goes on with whoever may answer', async () => {
    model.script(plan);
    await t.owner().users.update({ id: t.ids.owner, fullName: 'Oyun Bat' });

    const before = model.chats().length;

    await assign('emp-1');
    await settle();

    const turn = model.chats().slice(before);

    expect(turn).toHaveLength(2);
    expect(userTextOf(turn[0])).toContain('You were assigned the hr.employee emp-1 "Onboard Bat"');

    expect(await workOn(t.owner(), 'emp-1')).toMatchObject({
      status: 'needs_you',
      steps: [
        { title: 'Read the task', done: true },
        { title: 'Close it', done: false },
      ],
      question: { text: 'Close the task?', options: ['Close', 'Keep'] },
      canAnswer: true,
    });

    // Who gave the work finds it in their own list, with the record and the AI employee by name.
    const given = await t.owner().assistantWorks.given({});

    expect(given.totalCount).toBe(1);
    expect(given.data).toMatchObject([
      {
        recordType: 'hr.employee',
        recordId: 'emp-1',
        recordName: 'Onboard Bat',
        agentName: 'Onboarder',
        status: 'needs_you',
        question: { text: 'Close the task?' },
        canAnswer: true,
      },
    ]);
    expect((await t.member().assistantWorks.given({})).data).toEqual([]);
    expect((await t.owner().assistantWorks.given({ status: 'working,needs_you' })).totalCount).toBe(
      1,
    );
    expect((await t.owner().assistantWorks.given({ status: 'done,blocked' })).data).toEqual([]);
    await expect(t.owner().assistantWorks.given({ status: 'asleep' })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });

    const seenByMember = await workOn(t.member(), 'emp-1');

    expect((await t.owner().assistant.threads({})).data).toEqual([]);
    expect(seenByMember).toMatchObject({ canAnswer: false, canEscalate: false, escalation: null });
    await expect(
      t.owner().assistantWorks.answer({ id: seenByMember?.id ?? '', option: 'Later' }),
    ).rejects.toMatchObject({
      code: 'INVALID_INPUT',
      message: 'Pick one of: Close, Keep',
      data: { issues: [{ path: ['option'] }] },
    });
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
    ).rejects.toMatchObject({
      code: 'NOT_ALLOWED',
      message: 'Onboarder is not waiting for an answer',
    });

    const { data } = await t.owner().notifications.list({ kind: 'core.assistant.work' });

    expect(data).toMatchObject([
      {
        title: 'Onboarder finished on Onboard Bat',
        body: 'Closed the task.',
        data: { record: 'Onboard Bat', context: 'done', agent: 'Onboarder' },
      },
      {
        title: 'Onboarder needs you on Onboard Bat',
        body: 'Close the task?',
        data: { record: 'Onboard Bat', context: 'needs_you', agent: 'Onboarder' },
      },
    ]);
  });

  it('keeps one open work per record, and stops when it is unassigned or someone else gets it', async () => {
    model.script(plan);

    await assign('emp-2');
    await settle();

    const told = await toldMember();

    await assign('emp-2', [agent.userId, t.ids.member]);
    await settle();

    expect(await workOn(t.owner(), 'emp-2')).toMatchObject({ status: 'needs_you' });
    expect(await toldMember()).toBe(told + 1);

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

  it('goes on with the rights of whoever answered, not of who assigned it', async () => {
    model.script(
      asking(undefined, (request) =>
        lastToolResult(request) === null
          ? { tool: 'callApi', input: { procedure: 'automations.list', input: {} } }
          : finish('not_done', 'You may not see automations.')(request),
      ),
    );

    await assign('emp-8');
    await settle();

    const work = await workOn(t.member(), 'emp-8');

    expect(work).toMatchObject({ status: 'needs_you', canAnswer: true });

    await t.member().assistantWorks.answer({ id: work?.id ?? '', option: 'Close' });
    await settle();

    expect(userTextOf(model.chats().at(-1))).toBe('A teammate answered "Close the task?": Close');
    expect(model.lastToolResult()).toContain(
      "You don't have automations.view, so the agent can't do it for you",
    );
    expect(await workOn(t.member(), 'emp-8')).toMatchObject({
      status: 'blocked',
      answeredBy: t.ids.member,
      result: 'You may not see automations.',
      denied: { permission: 'automations.view', lacking: 'member' },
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
    const told = await toldMember();

    await assign('emp-7', [agent.userId, t.ids.member], null);
    await settle();

    expect(await workOn(t.owner(), 'emp-7')).toBeNull();
    expect(await toldMember()).toBe(told + 1);
  });

  it('asks no question that needs a permission no role has', async () => {
    model.script(
      inSteps({
        tool: 'askTeam',
        input: { text: 'Close the task?', options: ['Close', 'Keep'], permission: 'no.such.right' },
      }),
    );

    await assign('emp-9');
    await settle();

    expect(model.lastToolResult()).toContain('There is no permission "no.such.right"');
    expect(await workOn(t.owner(), 'emp-9')).toMatchObject({ status: 'partial', question: null });
  });

  it('runs as the agent it was assigned to, with that agent’s instructions', async () => {
    model.script(finish('done', 'Welcomed Bat.'));

    const greeter = await teamAgent(
      t.owner(),
      'Greeter',
      'Always welcome new hires by their first name.',
    );

    await assign('emp-10', [greeter.userId]);
    await settle();

    const work = await workOn(t.owner(), 'emp-10');

    expect(work).toMatchObject({ status: 'done', agentId: greeter.userId });

    const system = systemOf(model.chats().at(-1) ?? { model: '', messages: [] });

    expect(system).toContain('You are Greeter');
    expect(system).toContain('Always welcome new hires by their first name.');
    expect(system).not.toContain('You are Onboarder');
  });

  it('starts no work for an agent taken off the team', async () => {
    const away = await teamAgent(t.owner(), 'Away');

    await t.owner().agents.update({ id: away.id, inTeam: false });
    await assign('emp-11', [away.userId]);
    await settle();

    expect(await workOn(t.owner(), 'emp-11')).toBeNull();
  });

  it('is blocked, saying who lacks what, when its role can’t see the record', async () => {
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '1',
      scopes: ['activities:write', 'events:write'],
      timelines: [{ type: 'hr.employee', label: 'Employee', permission: 'hr.employee.view' }],
      permissions: [{ action: 'hr.employee.view', label: 'See employees' }],
    });

    await assign('emp-3');
    await settle();

    expect(await workOn(t.owner(), 'emp-3')).toMatchObject({
      status: 'blocked',
      result: null,
      denied: { permission: 'hr.employee.view', lacking: 'agent' },
    });

    const { data } = await t.owner().notifications.list({ kind: 'core.assistant.work' });

    expect(data[0]).toMatchObject({
      title: 'Onboarder is blocked on Onboard Bat',
      body: 'Its access lacks: See employees',
    });
  });
});
