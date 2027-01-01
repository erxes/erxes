import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps, userTextOf } from './fakeModel';
import { makeDue, settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0045';

const TOMORROW = new Date(Date.now() + 24 * 3600 * 1000).toISOString();

describe('the works a member gave, as their inbox', { timeout: 120_000 }, () => {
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
  });

  afterAll(() => model.close());

  /** The owner assigns a record to the AI employee, which works on it; the work it became. */
  const give = async (recordId: string) => {
    await t.hr().events.publish({
      events: [
        {
          type: 'hr.employee.assigned',
          entityType: 'hr.employee',
          entityId: recordId,
          actorUserId: t.ids.owner,
          notify: {
            userIds: [agent.userId],
            title: 'Onboard Bat is assigned to you',
            assigns: true,
            recordName: 'Onboard Bat',
          },
        },
      ],
    });
    await settle();

    return workOn(recordId);
  };

  const workOn = async (recordId: string) => {
    const work = await t.owner().assistantWorks.get({ recordType: 'hr.employee', recordId });

    if (!work) throw new Error(`no work on ${recordId}`);

    return work;
  };

  const inInbox = async (id: string) =>
    (await t.owner().assistantWorks.given({ inbox: true })).data.some((work) => work.id === id);

  const unreadNews = async () =>
    (await t.owner().notifications.list({ kind: 'core.assistant.work', unread: 'true' })).data
      .length;

  const finish = { tool: 'finishWork', input: { outcome: 'done', summary: 'All set.' } };

  it('keeps how a work ended until the member accepts it', async () => {
    model.script(() => finish);

    const { id } = await give('emp-1');

    expect(await inInbox(id)).toBe(true);
    expect(await unreadNews()).toBe(1);
    await expect(t.member().assistantWorks.review({ id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });

    await t.owner().assistantWorks.review({ id });

    expect(await inInbox(id)).toBe(false);
    expect(await unreadNews()).toBe(0);
    expect((await t.owner().assistantWorks.given({})).data.map((work) => work.id)).toContain(id);
  });

  it('sends a work back with what to do differently, and brings it back once it ends', async () => {
    model.script(() => finish);

    const { id } = await give('emp-2');

    await t.owner().assistantWorks.review({ id });
    await t.owner().assistantWorks.redo({ id, note: 'Use the March list' });

    expect(await workOn('emp-2')).toMatchObject({ status: 'working', result: null });
    await expect(t.owner().assistantWorks.redo({ id })).rejects.toMatchObject({
      code: 'NOT_ALLOWED',
    });

    await settle();

    expect(userTextOf(model.chats().at(-1))).toContain('Use the March list');
    expect(await workOn('emp-2')).toMatchObject({ status: 'done', result: 'All set.' });
    expect(await inInbox(id)).toBe(true);
  });

  it("takes an answer in the member's own words", async () => {
    model.script((request) =>
      userTextOf(request).includes(' answered "')
        ? finish
        : inSteps({
            tool: 'askTeam',
            input: { text: 'Which laptop?', options: ['13 inch', '15 inch'] },
          })(request),
    );

    const { id, status } = await give('emp-3');

    expect(status).toBe('needs_you');
    await expect(t.owner().assistantWorks.review({ id })).rejects.toMatchObject({
      code: 'NOT_ALLOWED',
    });

    await t.owner().assistantWorks.answer({ id, option: 'The one Saraa returned last week' });
    await settle();

    expect(userTextOf(model.chats().at(-1))).toContain('The one Saraa returned last week');
    expect(await workOn('emp-3')).toMatchObject({ status: 'done' });
  });

  it('snoozes a work, then tells of it again', async () => {
    model.script(() => finish);

    const { id } = await give('emp-4');

    await expect(
      t.owner().assistantWorks.snooze({ id, until: '2020-01-01T00:00:00.000Z' }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    await t.owner().assistantWorks.snooze({ id, until: TOMORROW });

    const before = await unreadNews();

    expect(await inInbox(id)).toBe(false);

    await makeDue();
    await settle();

    expect(await inInbox(id)).toBe(true);
    expect(await unreadNews()).toBe(before + 1);
  });
});
