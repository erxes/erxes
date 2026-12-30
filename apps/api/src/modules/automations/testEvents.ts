import { type AutomationDefinition, isAppEvent } from '@erxes/core-contract';
import { type Db, events } from '@erxes/core-db';
import { and, desc, eq, getTableColumns } from 'drizzle-orm';
import { callerCan } from '~/http/access';
import { fail, notAllowed, notFound } from '~/http/errors';
import { contactName } from '~/modules/activities/contactHistory';
import { findSubscriptionId } from '~/modules/integrations/subscriptions';
import { findAutomation } from './automations.service';
import { triggerKey } from './triggerKey';

/** Event type emitted by an event or app trigger, or null for non-event triggers. */
export const triggerEventType = (trigger: AutomationDefinition['trigger']) =>
  trigger.kind === 'event' || trigger.kind === 'app' ? triggerKey({ trigger }) : null;

const eventScope = async (client: Db, trigger: AutomationDefinition['trigger']) => {
  const type = triggerEventType(trigger);

  if (!type) return null;

  if (trigger.kind !== 'app') return { type, entityId: null };

  const entityId = await findSubscriptionId(client, trigger);

  return entityId ? { type, entityId } : null;
};

/** Recent events of the automation's trigger type (or a draft trigger event for editors). */
export const listTestEvents = async (
  client: Db,
  id: string,
  input: { event?: string; limit: number },
) => {
  if (!callerCan('events.view')) throw notAllowed('events.view');

  if (input.event !== undefined && !callerCan('automations.manage')) {
    throw notAllowed('automations.manage');
  }

  const row = await findAutomation(client, id);

  // App events are scoped by subscription identity, which a bare event-type override lacks.
  const scope =
    input.event !== undefined
      ? isAppEvent(input.event)
        ? null
        : { type: input.event, entityId: null }
      : await eventScope(client, row.definition.trigger);

  if (!scope) return { data: [] };

  const where = scope.entityId
    ? and(eq(events.type, scope.type), eq(events.entityId, scope.entityId))
    : eq(events.type, scope.type);

  const data = await client
    .select({
      ...getTableColumns(events),
      subjectName: contactName(client, events.subjectType, events.subjectId),
    })
    .from(events)
    .where(where)
    .orderBy(desc(events.occurredAt), desc(events.id))
    .limit(input.limit);

  return { data };
};

/** Loads one event matching the active trigger for a dry run, scoped to the org by RLS. */
export const loadTestEvent = async (
  client: Db,
  trigger: AutomationDefinition['trigger'],
  eventId: string,
) => {
  if (!callerCan('events.view')) throw notAllowed('events.view');

  if (!triggerEventType(trigger)) {
    throw fail('INVALID_INPUT', 'eventId applies only to event or app triggers', {
      issues: [{ path: ['eventId'], message: 'Applies only to event or app triggers' }],
    });
  }

  const scope = await eventScope(client, trigger);

  if (!scope) throw notFound('Event');

  const where = scope.entityId
    ? and(eq(events.id, eventId), eq(events.type, scope.type), eq(events.entityId, scope.entityId))
    : and(eq(events.id, eventId), eq(events.type, scope.type));

  const [row] = await client.select().from(events).where(where).limit(1);

  if (!row) throw notFound('Event');

  return row;
};
