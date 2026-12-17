import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { consumerJob } from '~/modules/events/consumers';
import { timelineConsumer } from '~/modules/events/coreConsumers';
import { adminDb, dbError, useTestDatabase } from './db';
import { settle } from './settle';
import { useTwoOrgs } from './support';

/**
 * What core still keeps of a record: its events, those still carrying a timeline line, and
 * members' notifications about it.
 */
const left = async (entityId: string) =>
  (
    await adminDb().execute<{ events: number; summaries: number; notifications: number }>(
      sql`select
        (select count(*)::int from core_events where entity_id = ${entityId}) as events,
        (select count(summary)::int from core_events where entity_id = ${entityId}) as summaries,
        (select count(*)::int from core_notifications where entity_id = ${entityId}) as notifications`,
    )
  ).rows[0];

/** A plugin deleting a record for good erases it from core's timelines and notifications. */
describe('erasing a record’s history', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const summaries = async (targetType: string, targetId: string) =>
    (await t.owner().activities.list({ targetType, targetId, kind: 'plugins' })).data.map(
      (entry) => entry.summary,
    );

  /** `core_publish_event()` in the hr plugin's transaction, naming its employee; returns the event id. */
  const publish = async (
    type: string,
    entity: { type: string; id: string },
    extra: { summary: string; subjectId: string; notify: { userIds: string[]; title: string } },
  ) => {
    const { rows } = await adminDb().execute<{ id: string }>(
      sql`select core_publish_event(
        p_org_id => ${t.ids.org}, p_source => 'hr', p_type => ${type},
        p_subject_type => 'customer', p_subject_id => ${extra.subjectId},
        p_summary => ${extra.summary}, p_link => ${`/hr/employees/${entity.id}`},
        p_entity_type => ${entity.type}, p_entity_id => ${entity.id},
        p_notify => ${JSON.stringify(extra.notify)}::jsonb
      ) as id`,
    );

    return rows[0]?.id ?? '';
  };

  beforeAll(async () => {
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '1',
      scopes: ['events:write'],
      timelines: [{ type: 'hr.employee', label: 'Employee' }],
    });
  });

  it('leaves nothing on the timelines and keeps the event for its deliveries', async () => {
    const customer = await t.owner().customers.create({ firstName: 'Gone' });
    const notify = { userIds: [t.ids.member], title: 'Leave approved' };

    const goneEvent = await publish(
      'hr.leave.approved',
      { type: 'hr.employee', id: 'emp-gone' },
      { summary: 'Leave approved: 2 days', subjectId: customer.id, notify },
    );

    await publish(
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

    expect(await left('emp-gone')).toEqual({ events: 1, summaries: 1, notifications: 1 });

    await adminDb().execute(
      sql`select core_erase_record_history(${t.ids.org}, 'hr', 'hr.employee', 'emp-gone')`,
    );

    expect(
      (await t.owner().activities.list({ targetType: 'hr.employee', targetId: 'emp-gone' })).data,
    ).toEqual([]);
    expect(await summaries('customer', customer.id)).toEqual(['Leave approved: 1 day']);
    // The event stays for webhooks, automations and subscribers still to get it, without its line.
    expect(await left('emp-gone')).toEqual({ events: 1, summaries: 0, notifications: 0 });
    expect(await left('emp-kept')).toEqual({ events: 1, summaries: 1, notifications: 1 });

    // A timeline job still to run for it adds nothing back.
    await consumerJob(timelineConsumer).enqueue(adminDb(), {
      orgId: t.ids.org,
      payload: { eventId: goneEvent },
    });
    await settle();

    expect(
      (await t.owner().activities.list({ targetType: 'hr.employee', targetId: 'emp-gone' })).data,
    ).toEqual([]);
    expect(await summaries('customer', customer.id)).toEqual(['Leave approved: 1 day']);
    expect(
      await dbError(
        adminDb().execute(
          sql`select core_erase_record_history(${t.ids.org}, 'hr', 'ecom.order', 'emp-kept')`,
        ),
      ),
    ).toMatch(/the entity type must start with "hr\."/);
    // `_` in a plugin's name is a letter, not a wildcard: plugin h_ owns no hr.* records.
    expect(
      await dbError(
        adminDb().execute(
          sql`select core_erase_record_history(${t.ids.org}, 'h_', 'hr.employee', 'emp-kept')`,
        ),
      ),
    ).toMatch(/the entity type must start with "h_\."/);
  });
});
