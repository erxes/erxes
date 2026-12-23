import { agentEscalations, assistantWorks, newId, users } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { adminDb, useTestDatabase } from './db';
import { connectProvider, fakeModel, lastToolResult, type Script, userTextOf } from './fakeModel';
import { settle } from './settle';
import { type CoreClient, useTwoOrgs } from './support';
import { giveEmployeeRole, teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0071';

const AUTOMATOR = newId();

const refusedThenDone: Script = (request) => {
  if (userTextOf(request).includes('answered the request'))
    return {
      tool: 'finishWork',
      input: { outcome: 'done', summary: 'Went on with what was shared.' },
    };

  return lastToolResult(request) === null
    ? { tool: 'callApi', input: { procedure: 'automations.list', input: {} } }
    : { tool: 'finishWork', input: { outcome: 'not_done', summary: 'I may not see automations.' } };
};

const workOn = async (api: CoreClient, recordId: string) => {
  const work = await api.assistantWorks.get({ recordType: 'hr.employee', recordId });

  if (!work) throw new Error(`No work on ${recordId}`);

  return work;
};

describe('an AI employee refused what its giver lacks', { timeout: 120_000 }, () => {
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
      permissions: [{ action: 'hr.employee.view', label: 'See employees' }],
      timelines: [{ type: 'hr.employee', label: 'Employee' }],
    });
    agent = await teamAgent(t.owner(), 'Onboarder');
    await giveEmployeeRole(t.owner(), agent.userId, [
      'contacts.view',
      'automations.view',
      'hr.employee.view',
    ]);
  });

  afterAll(() => model.close());

  const assign = (recordId: string, by: string) =>
    t.hr().events.publish({
      events: [
        {
          type: 'hr.employee.assigned',
          entityType: 'hr.employee',
          entityId: recordId,
          actorUserId: by,
          notify: {
            userIds: [agent.userId],
            title: 'Onboard Bat is assigned to you',
            assigns: true,
            recordName: 'Onboard Bat',
          },
        },
      ],
    });

  const refusedFor = async (recordId: string) => {
    model.script(refusedThenDone);
    await assign(recordId, t.ids.member);
    await settle();

    return workOn(t.member(), recordId);
  };

  it('lets the giver ask who holds it, and goes on with what a holder shares', async () => {
    const work = await refusedFor('emp-31');

    expect(work).toMatchObject({
      status: 'blocked',
      denied: { permission: 'automations.view', lacking: 'member' },
      canEscalate: true,
      escalation: null,
    });
    expect(await workOn(t.owner(), 'emp-31')).toMatchObject({ canEscalate: false });
    await expect(t.owner().assistantWorks.escalate({ id: work.id })).rejects.toMatchObject({
      status: 403,
      code: 'NOT_ALLOWED',
    });

    const asked = await t.member().assistantWorks.escalate({ id: work.id });

    expect(asked).toMatchObject({
      canEscalate: false,
      escalation: { status: 'open', permission: 'automations.view', canDecide: false },
    });
    await expect(t.member().assistantWorks.escalate({ id: work.id })).rejects.toMatchObject({
      status: 403,
    });

    const told = await t.owner().notifications.list({ kind: 'core.assistant.escalation' });

    expect(told.data).toHaveLength(1);
    expect(told.data[0]?.title).toContain('needs your help on Onboard Bat');

    const id = asked.escalation?.id ?? '';

    expect((await workOn(t.owner(), 'emp-31')).escalation).toMatchObject({ canDecide: true });
    await expect(
      t.member().assistantWorks.share({ id, text: 'Two automations.' }),
    ).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      t.other().assistantWorks.share({ id, text: 'Two automations.' }),
    ).rejects.toMatchObject({
      status: 404,
    });

    await t
      .owner()
      .assistantWorks.share({ id, text: 'There are two automations: Welcome and Payday.' });
    await settle();

    expect(userTextOf(model.chats().at(-1))).toContain(
      'There are two automations: Welcome and Payday.',
    );
    expect(await workOn(t.member(), 'emp-31')).toMatchObject({
      status: 'done',
      result: 'Went on with what was shared.',
      escalation: {
        status: 'shared',
        sharedText: 'There are two automations: Welcome and Payday.',
      },
    });
    await expect(t.owner().assistantWorks.decline({ id, note: 'Too late.' })).rejects.toMatchObject(
      {
        status: 403,
      },
    );

    const answered = await t.member().notifications.list({ kind: 'core.assistant.escalation' });

    expect(answered.data[0]?.title).toContain('answered your request');
  });

  it('keeps the work as it ended when a holder declines, and the giver may not ask again', async () => {
    const work = await refusedFor('emp-32');
    const asked = await t.member().assistantWorks.escalate({ id: work.id });
    const chats = model.chats().length;

    await t.owner().assistantWorks.decline({ id: asked.escalation?.id ?? '', note: 'Ask Saraa.' });
    await settle();

    expect(model.chats()).toHaveLength(chats);
    expect(await workOn(t.member(), 'emp-32')).toMatchObject({
      status: 'blocked',
      canEscalate: false,
      escalation: { status: 'declined', note: 'Ask Saraa.' },
    });

    const audit = await t.owner().audit.list({ targetId: asked.escalation?.id ?? '' });

    expect(audit.data.map((entry) => [entry.action, entry.metadata])).toEqual(
      expect.arrayContaining([
        ['agent_escalation.created', expect.objectContaining({ permission: 'automations.view' })],
        ['agent_escalation.decided', { status: 'declined', permission: 'automations.view' }],
      ]),
    );
  });

  it('refuses a decision once the request expired, before the expiry job runs', async () => {
    const work = await refusedFor('emp-33');
    const asked = await t.member().assistantWorks.escalate({ id: work.id });
    const id = asked.escalation?.id ?? '';

    await adminDb()
      .update(agentEscalations)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(agentEscalations.id, id));

    expect((await workOn(t.owner(), 'emp-33')).escalation).toMatchObject({
      status: 'open',
      canDecide: false,
    });
    await expect(t.owner().assistantWorks.share({ id, text: 'Late.' })).rejects.toMatchObject({
      status: 403,
      code: 'NOT_ALLOWED',
    });
  });

  it('keeps the question out of views and notifications without the work permissions', async () => {
    const work = await refusedFor('emp-35');
    const summary = 'A summary that requires contact access.';

    const role = await t.owner().roles.create({
      name: 'Automation reviewer',
      permissions: ['hr.employee.view', 'automations.view', 'contacts.view'],
    });

    const reviewerId = newId();
    await adminDb().insert(users).values({
      id: reviewerId,
      orgId: t.ids.org,
      email: 'reviewer@acme.mn',
      role: role.key,
      status: 'active',
    });
    await adminDb()
      .update(assistantWorks)
      .set({ result: summary, visibleWith: ['contacts.edit'] })
      .where(eq(assistantWorks.id, work.id));

    const reviewer = t.client({ user: reviewerId, org: t.ids.org });
    const asked = await t.member().assistantWorks.escalate({ id: work.id });
    expect(asked.escalation?.question).toBe(summary);
    expect(await workOn(t.owner(), 'emp-35')).toMatchObject({
      result: summary,
      escalation: { question: summary },
    });
    expect(await workOn(reviewer, 'emp-35')).toMatchObject({
      result: null,
      hidden: true,
      escalation: { question: null, canDecide: true },
    });
    const kind = 'core.assistant.escalation';
    expect((await reviewer.notifications.list({ kind })).data).toContainEqual(
      expect.objectContaining({ entityId: 'emp-35', body: null }),
    );
    expect((await t.owner().notifications.list({ kind })).data).toContainEqual(
      expect.objectContaining({ entityId: 'emp-35', body: summary }),
    );

    await reviewer.assistantWorks.share({
      id: asked.escalation?.id ?? '',
      text: 'There are two automations.',
    });
    await settle();

    expect(await workOn(t.owner(), 'emp-35')).toMatchObject({
      status: 'done',
      result: 'Went on with what was shared.',
      escalation: { status: 'shared', question: summary },
    });
    expect(await workOn(reviewer, 'emp-35')).toMatchObject({
      result: 'Went on with what was shared.',
      hidden: false,
      escalation: { question: null },
    });
  });

  it('asks only holders who may also see the record', async () => {
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '1',
      scopes: ['activities:write', 'events:write'],
      permissions: [{ action: 'hr.employee.view', label: 'See employees' }],
      timelines: [{ type: 'hr.employee', label: 'Employee', permission: 'hr.employee.view' }],
    });

    const staff = await t
      .owner()
      .roles.create({ name: 'Staff', permissions: ['hr.employee.view'] });

    const robots = await t
      .owner()
      .roles.create({ name: 'Robots', permissions: ['automations.view'] });

    await adminDb().update(users).set({ role: staff.key }).where(eq(users.id, t.ids.member));
    await adminDb().insert(users).values({
      id: AUTOMATOR,
      orgId: t.ids.org,
      email: 'automator@acme.mn',
      role: robots.key,
      status: 'active',
    });

    const work = await refusedFor('emp-34');

    expect(work).toMatchObject({
      canEscalate: true,
      denied: { permission: 'automations.view', lacking: 'member' },
    });

    await t.member().assistantWorks.escalate({ id: work.id });

    const automator = t.client({ user: AUTOMATOR, org: t.ids.org });
    const told = await t.owner().notifications.list({ kind: 'core.assistant.escalation' });

    expect(told.data.some((entry) => entry.entityId === 'emp-34')).toBe(true);
    expect(
      (await automator.notifications.list({ kind: 'core.assistant.escalation' })).data,
    ).toEqual([]);
  });
});
