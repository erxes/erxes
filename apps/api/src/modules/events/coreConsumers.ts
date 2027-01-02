import { EventNotify } from '@erxes/core-contract';
import {
  activities,
  type Caller,
  companies,
  customers,
  type Db,
  type events,
  newId,
  runAs,
} from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { agentAmong, contactName, contactOwner } from '~/modules/activities/noteMentions';
import { pluginTimeline } from '~/modules/activities/timelineAccess';
import { followAssignment } from '~/modules/assistant/works/assignment.service';
import { notify } from '~/modules/notifications/notifications.service';
import type { EventConsumer } from './consumers';

type EventRow = typeof events.$inferSelect;

/** The plugin that published the event (both consumers skip core's own). */
const publisherOf = (event: EventRow): Caller => ({
  type: 'plugin',
  plugin: event.source,
  scopes: [],
});

const actorUserOf = (event: EventRow) =>
  event.actorType === 'user' ? (event.actorId ?? undefined) : undefined;

/**
 * The event's timeline entry on one target. Keyed by the event (and the
 * target kind), so a retried job adds nothing; returns whether it was added.
 */
const addEntry = async (
  tx: Db,
  event: EventRow,
  target: { targetType: string; targetId: string; id: string; dedupeKey: string },
) => {
  const [entry] = await tx
    .insert(activities)
    .values({
      ...target,
      source: event.source,
      type: event.type,
      summary: event.summary,
      data: event.payload,
      entityType: event.entityType,
      entityId: event.entityId,
      link: event.link,
      actorType: event.actorType,
      actorId: event.actorId,
      agentKeyId: event.agentKeyId,
      occurredAt: event.occurredAt,
    })
    .onConflictDoNothing()
    .returning({ id: activities.id });

  return Boolean(entry);
};

/**
 * The plugin's own record (`entityType`, `entityId`) gets the entry when the
 * plugin's manifest declares that type in `timelines`; a type of another
 * plugin's or core's is ignored.
 */
const addRecordEntry = async (tx: Db, event: EventRow) => {
  const { entityType, entityId } = event;

  if (!entityType || !entityId || !entityType.startsWith(`${event.source}.`)) return;

  if (!(await pluginTimeline(tx, entityType))) return;

  await addEntry(tx, event, {
    id: newId(),
    targetType: entityType,
    targetId: entityId,
    dedupeKey: `event:${event.id}:record`,
  });
};

/**
 * The customer or company (`subjectType`, `subjectId`) gets the entry; its
 * owner hears about it in that plugin's inbox.
 */
const addSubjectEntry = async (tx: Db, event: EventRow) => {
  const { subjectType, subjectId, summary } = event;

  if (!subjectType || !subjectId || !summary) return;

  const table = subjectType === 'customer' ? customers : companies;

  const [subject] = await tx
    .select({ ownerId: table.ownerId })
    .from(table)
    .where(eq(table.id, subjectId))
    .limit(1);

  if (!subject) return;

  const { ownerId } = subject;

  const added = await addEntry(tx, event, {
    id: event.id,
    targetType: subjectType,
    targetId: subjectId,
    dedupeKey: `event:${event.id}`,
  });

  if (added && ownerId && ownerId !== event.actorId) {
    await runAs(publisherOf(event), () =>
      notify(tx, {
        userIds: [ownerId],
        kind: event.type,
        title: summary,
        link:
          event.link ??
          `/contacts/${subjectType === 'customer' ? 'customers' : 'companies'}/${subjectId}`,
        entityType: event.entityType ?? subjectType,
        entityId: event.entityId ?? subjectId,
        data: { targetType: subjectType, targetId: subjectId },
        actorUserId: actorUserOf(event),
        agentKeyId: event.agentKeyId,
        dedupeKey: `event:${event.id}:owner`,
      }),
    );
  }
};

/**
 * A plugin event with a `summary` goes on the timelines it names: the
 * plugin's own record and the customer or company (one event can reach both).
 */
export const timelineConsumer: EventConsumer = {
  name: 'core.timeline',
  async handle(tx, event) {
    if (event.source === 'core' || !event.summary) return;

    await addRecordEntry(tx, event);
    await addSubjectEntry(tx, event);
  },
};

/** What core says of a contact's owner: as it was created, and each change from one to another. */
const Ownership = z.object({
  ownerId: z.string().nullish(),
  changes: z
    .object({ ownerId: z.tuple([z.string().nullish(), z.string().nullish()]).optional() })
    .optional(),
  _import: z.unknown().optional(),
});

const OWNED = new Set([
  'core.customer.created',
  'core.customer.updated',
  'core.company.created',
  'core.company.updated',
]);

/**
 * A customer or company a member gives to an AI employee becomes its work, as a plugin's record
 * does; taking it back stops that. An import's rows don't: thousands would start at once.
 */
export const contactOwnersConsumer: EventConsumer = {
  name: 'core.contact_owners',
  async handle(tx, event) {
    const { subjectType, subjectId } = event;

    if (event.source !== 'core' || !OWNED.has(event.type) || !subjectType || !subjectId) return;

    const { ownerId, changes, _import } = Ownership.parse(event.payload);
    const [before, after] = changes ? (changes.ownerId ?? []) : [null, ownerId];
    const owners = [before, after].flatMap((id) => id ?? []);

    if (_import || !(await agentAmong(tx, owners))) return;

    // Events may be handled out of turn: the one that tells of today's owner decides.
    if ((await contactOwner(tx, subjectType, subjectId)) !== (after ?? null)) return;

    const recordName = await contactName(tx, subjectType, subjectId);

    await followAssignment(
      tx,
      event.orgId,
      { recordType: subjectType, recordId: subjectId },
      {
        userIds: after ? [after] : [],
        by: actorUserOf(event),
        title: recordName ?? subjectType,
        recordName,
      },
    );
  },
};

/** Events with `notify` reach those members' inboxes. */
export const notificationsConsumer: EventConsumer = {
  name: 'core.notifications',
  async handle(tx, event) {
    if (event.source === 'core' || !event.notify) {
      return;
    }

    const request = EventNotify.parse(event.notify);
    const actor = actorUserOf(event);

    const agent =
      request.assigns && event.entityType && event.entityId
        ? await followAssignment(
            tx,
            event.orgId,
            { recordType: event.entityType, recordId: event.entityId },
            {
              userIds: request.userIds,
              by: actor,
              title: request.title,
              recordName: request.recordName,
            },
          )
        : undefined;

    const userIds = request.userIds.filter(
      (id) => id !== agent && !(request.assigns && id === actor),
    );

    if (!userIds.length) return;

    await runAs(publisherOf(event), () =>
      notify(tx, {
        userIds,
        kind: event.type,
        title: request.title,
        body: request.body,
        link: request.link ?? event.link ?? undefined,
        data: request.text ? { text: request.text } : undefined,
        priority: request.priority,
        entityType: event.entityType ?? undefined,
        entityId: event.entityId ?? undefined,
        actorUserId: actorUserOf(event),
        agentKeyId: event.agentKeyId,
        dedupeKey: `event:${event.id}`,
      }),
    );
  },
};
