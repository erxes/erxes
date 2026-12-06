import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps } from './fakeModel';
import { settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0044';

describe('an agent saying how its work went', { timeout: 120_000 }, () => {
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
    agent = await teamAgent(t.owner(), 'Onboarder', { areas: { contacts: 'read' } });
  });

  afterAll(() => model.close());

  const workOn = (recordId: string) =>
    t.owner().assistantWorks.get({ recordType: 'hr.employee', recordId });

  const assign = (recordId: string) =>
    t.hr().events.publish({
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

  it('is only partly done when it stops without saying how it went', async () => {
    model.script(() => ({ text: 'Deleted every product.' }));

    await assign('emp-12');
    await settle();

    expect(await workOn('emp-12')).toMatchObject({
      status: 'partial',
      result: 'Deleted every product.',
    });

    const { data } = await t.owner().notifications.list({ kind: 'core.assistant.work' });

    expect(data[0]).toMatchObject({ title: 'Onboarder finished part of it on Onboard Bat' });
  });

  it('finds the procedures its access does not reach, marked, so it can say so', async () => {
    model.script(
      inSteps(
        { tool: 'searchApi', input: { query: 'list products' } },
        { tool: 'finishWork', input: { outcome: 'not_done', summary: 'No access to products.' } },
      ),
    );

    await assign('emp-13');
    await settle();

    expect(model.lastToolResult()).toContain('{"procedure":"products.list","allowed":false');
    expect(await workOn('emp-13')).toMatchObject({
      status: 'blocked',
      result: 'No access to products.',
    });
  });
});
