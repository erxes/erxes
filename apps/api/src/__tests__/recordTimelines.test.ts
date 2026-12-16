import { BotNotification } from '@erxes/core-contract';
import { pluginInstallations, plugins } from '@erxes/core-db';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { consumerJob } from '~/modules/events/consumers';
import { timelineConsumer } from '~/modules/events/coreConsumers';
import { adminDb, dbError, useTestDatabase } from './db';
import { pluginApi } from './pluginApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

/** How many of a record's events and notifications core still keeps. */
const left = async (entityId: string) =>
  (
    await adminDb().execute<{ events: number; notifications: number }>(
      sql`select
        (select count(*)::int from core_events where entity_id = ${entityId}) as events,
        (select count(*)::int from core_notifications where entity_id = ${entityId}) as notifications`,
    )
  ).rows[0];

/** Plugin events that name the plugin's own record land on that record's Activity tab. */
describe('record timelines from plugin events', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const emp1 = { targetType: 'hr.employee', targetId: 'emp-1' };
  let hr: Awaited<ReturnType<typeof pluginApi>>;

  const summaries = async (targetType: string, targetId: string) =>
    (await t.owner().activities.list({ targetType, targetId, kind: 'plugins' })).data.map(
      (entry) => entry.summary,
    );

  /** `core_publish_event()` in the plugin's transaction; returns the event id. */
  const publish = async (
    source: string,
    type: string,
    entity: { type: string; id: string },
    extra: {
      summary?: string;
      subjectId?: string;
      actorUserId?: string;
      agentKeyId?: string;
      notify?: { userIds: string[]; title: string };
    } = {},
  ) => {
    const { rows } = await adminDb().execute<{ id: string }>(
      sql`select core_publish_event(
        p_org_id => ${t.ids.org}, p_source => ${source}, p_type => ${type},
        p_payload => '{"days":3}'::jsonb,
        p_subject_type => ${extra.subjectId ? 'customer' : null}, p_subject_id => ${extra.subjectId ?? null},
        p_summary => ${extra.summary ?? null}, p_link => ${`/hr/employees/${entity.id}`},
        p_entity_type => ${entity.type}, p_entity_id => ${entity.id},
        p_notify => ${extra.notify ? JSON.stringify(extra.notify) : null}::jsonb,
        p_actor_user_id => ${extra.actorUserId ?? null}, p_agent_key_id => ${extra.agentKeyId ?? null}
      ) as id`,
    );

    return rows[0]?.id ?? '';
  };

  const newKey = async (client: ReturnType<typeof t.owner>) =>
    (
      await client.apiKeys.create({
        kind: 'regular',
        areas: { contacts: 'read' },
        pluginAccess: {},
        ownRecords: false,
        unitIds: [],
        tagIds: [],
        allowedIps: [],
        name: 'Leave helper',
        lifetimeDays: null,
      })
    ).apiKey.id;

  afterAll(async () => {
    await hr.close();
  });

  beforeAll(async () => {
    hr = await pluginApi(t.url(''));
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '1',
      scopes: ['events:write'],
      timelines: [{ type: 'hr.employee', label: 'Employee' }],
      activityTypes: [
        { type: 'hr.leave.approved', label: 'Leave approved', icon: 'IconBeach', color: '#16a34a' },
      ],
    });
    await adminDb().insert(plugins).values({ name: 'ecom' }).onConflictDoNothing();
    await adminDb()
      .insert(pluginInstallations)
      .values({ orgId: t.ids.org, plugin: 'ecom', grantedScopes: [] })
      .onConflictDoNothing();
  });

  it('puts the event on the record and on its customer, once, for its organisation only', async () => {
    const customer = await t.owner().customers.create({ firstName: 'Bold' });

    const eventId = await publish(
      'hr',
      'hr.leave.approved',
      { type: 'hr.employee', id: 'emp-1' },
      { summary: 'Leave approved: 3 days', subjectId: customer.id },
    );

    await settle();

    const record = await t.owner().activities.list(emp1);

    expect(record.data).toHaveLength(1);
    expect(record.data[0]).toMatchObject({
      source: 'hr',
      type: 'hr.leave.approved',
      summary: 'Leave approved: 3 days',
      data: { days: 3 },
      link: '/hr/employees/emp-1',
      actorType: 'plugin',
      actorId: 'hr',
    });
    expect(await summaries('customer', customer.id)).toEqual(['Leave approved: 3 days']);

    // The consumer runs the event again (a retry): nothing new.
    await consumerJob(timelineConsumer).enqueue(adminDb(), {
      orgId: t.ids.org,
      payload: { eventId },
    });
    await settle();

    expect(await summaries('hr.employee', 'emp-1')).toEqual(['Leave approved: 3 days']);
    expect(await summaries('customer', customer.id)).toEqual(['Leave approved: 3 days']);

    // Another organisation sees nothing.
    expect((await t.other().activities.list(emp1)).data).toEqual([]);
  });

  it('ignores record types the publisher did not declare, and other plugins’ types', async () => {
    await publish(
      'hr',
      'hr.contract.signed',
      { type: 'hr.contract', id: 'c-1' },
      { summary: 'Signed' },
    );
    await publish(
      'ecom',
      'ecom.order.paid',
      { type: 'hr.employee', id: 'emp-2' },
      { summary: 'Paid order #1' },
    );
    // No summary: no timeline line.
    await publish('hr', 'hr.leave.approved', { type: 'hr.employee', id: 'emp-2' });
    await settle();

    expect(await summaries('hr.employee', 'emp-2')).toEqual([]);

    // Declared later, the type still has nothing from before.
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '2',
      scopes: ['events:write'],
      timelines: [
        { type: 'hr.employee', label: 'Employee' },
        { type: 'hr.contract', label: 'Contract' },
      ],
    });

    expect(await summaries('hr.contract', 'c-1')).toEqual([]);
  });

  it('takes a record instead of a subject over HTTP', async () => {
    await t.hr().events.publish({
      events: [
        {
          type: 'hr.leave.approved',
          summary: 'Leave approved: 1 day',
          entityType: 'hr.employee',
          entityId: 'emp-3',
        },
      ],
    });
    await settle();

    expect(await summaries('hr.employee', 'emp-3')).toEqual(['Leave approved: 1 day']);
  });

  it('marks what an agent did for a member, on the timeline and to a notified bot', async () => {
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '3',
      scopes: ['events:write', 'users:write', 'notifications:write'],
      api: { url: hr.url },
      subscriptions: ['core.notification.created'],
      timelines: [{ type: 'hr.employee', label: 'Employee' }],
    });

    const bot = await t.hr().users.add({ fullName: 'Scout', bot: true });
    const keyId = await newKey(t.owner());

    const byMember = {
      summary: 'Leave approved',
      actorUserId: t.ids.member,
      notify: { userIds: [bot.id], title: 'Leave approved' },
    };

    await publish(
      'hr',
      'hr.leave.approved',
      { type: 'hr.employee', id: 'sql-agent' },
      {
        ...byMember,
        agentKeyId: keyId,
      },
    );
    await publish('hr', 'hr.leave.approved', { type: 'hr.employee', id: 'sql-person' }, byMember);
    await t.hr().events.publish({
      events: [
        {
          type: 'hr.leave.approved',
          entityType: 'hr.employee',
          entityId: 'http-agent',
          ...byMember,
          agentKeyId: keyId,
        },
        {
          type: 'hr.leave.approved',
          entityType: 'hr.employee',
          entityId: 'http-person',
          ...byMember,
        },
      ],
    });
    await settle();

    const timelineMark = async (targetId: string) =>
      (await t.owner().activities.list({ targetType: 'hr.employee', targetId })).data.map(
        ({ actorId, agentKeyId }) => ({ actorId, agentKeyId }),
      );

    const botMarks = hr.received
      .flatMap((event) =>
        event.type === 'core.notification.created' ? [BotNotification.parse(event.payload)] : [],
      )
      .map(({ entityId, actorId, agentKeyId }) => ({ entityId, actorId, agentKeyId }))
      .toSorted((a, b) => String(a.entityId).localeCompare(String(b.entityId)));

    const marked = { actorId: t.ids.member, agentKeyId: keyId };
    const unmarked = { actorId: t.ids.member, agentKeyId: null };

    expect(await timelineMark('sql-agent')).toEqual([marked]);
    expect(await timelineMark('http-agent')).toEqual([marked]);
    expect(await timelineMark('sql-person')).toEqual([unmarked]);
    expect(await timelineMark('http-person')).toEqual([unmarked]);
    expect(botMarks).toEqual([
      { entityId: 'http-agent', ...marked },
      { entityId: 'http-person', ...unmarked },
      { entityId: 'sql-agent', ...marked },
      { entityId: 'sql-person', ...unmarked },
    ]);
  });

  it('erases a record’s history when its plugin deletes the record', async () => {
    const customer = await t.owner().customers.create({ firstName: 'Gone' });
    const notify = { userIds: [t.ids.member], title: 'Leave approved' };

    await publish(
      'hr',
      'hr.leave.approved',
      { type: 'hr.employee', id: 'emp-gone' },
      { summary: 'Leave approved: 2 days', subjectId: customer.id, notify },
    );
    await publish(
      'hr',
      'hr.leave.approved',
      { type: 'hr.employee', id: 'emp-kept' },
      { summary: 'Leave approved: 1 day', subjectId: customer.id, notify },
    );
    await settle();
    await t.owner().activities.addNote({
      targetType: 'hr.employee',
      targetId: 'emp-gone',
      body: 'Asked for more',
    });

    expect(await left('emp-gone')).toEqual({ events: 1, notifications: 1 });

    await adminDb().execute(
      sql`select core_erase_record_history(${t.ids.org}, 'hr', 'hr.employee', 'emp-gone')`,
    );

    expect(
      (await t.owner().activities.list({ targetType: 'hr.employee', targetId: 'emp-gone' })).data,
    ).toEqual([]);
    expect(await summaries('customer', customer.id)).toEqual(['Leave approved: 1 day']);
    expect(await left('emp-gone')).toEqual({ events: 0, notifications: 0 });
    expect(await left('emp-kept')).toEqual({ events: 1, notifications: 1 });
    expect(
      await dbError(
        adminDb().execute(
          sql`select core_erase_record_history(${t.ids.org}, 'hr', 'ecom.order', 'emp-kept')`,
        ),
      ),
    ).toMatch(/the entity type must start with "hr\."/);
  });

  it("refuses another organisation's agent key", async () => {
    const foreignKey = await newKey(t.other());

    const event = {
      type: 'hr.leave.approved',
      entityType: 'hr.employee',
      entityId: 'emp-4',
      summary: 'Leave approved',
      actorUserId: t.ids.member,
      agentKeyId: foreignKey,
    };

    await expect(t.hr().events.publish({ events: [event] })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_ACTOR',
    });
    expect(
      await dbError(
        publish('hr', event.type, { type: event.entityType, id: event.entityId }, event),
      ),
    ).toMatch(/is not an API key of organisation/);
    await settle();

    expect(await summaries('hr.employee', 'emp-4')).toEqual([]);
  });
});
