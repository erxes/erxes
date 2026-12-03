import type { EventInput } from '@erxes/core-contract';
import { caller, type Db, events, newId } from '@erxes/core-db';
import { sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { assertActors, assertAgentKeys, assertPluginNamespace } from '~/lib/guards';
import { assertTargets } from '~/modules/activities/timelineAccess';

/**
 * A plugin publishes events over HTTP (plugins on core's database use
 * `core_publish_event()` in their own transaction instead). Each event is
 * checked here, so mistakes come back as errors rather than being dropped.
 */
export const publishPluginEvents = async (client: Db, inputs: EventInput[]) => {
  const { plugin } = caller('plugin');

  for (const input of inputs) {
    assertPluginNamespace(plugin, input.type);

    if (input.summary && !input.subjectId && !input.entityId) {
      throw fail(
        'SUBJECT_REQUIRED',
        'A timeline summary needs a subject (customer or company) or a record (entityType)',
      );
    }
  }

  await assertTargets(
    client,
    inputs.flatMap(({ subjectType, subjectId }) =>
      subjectType && subjectId ? [{ type: subjectType, id: subjectId }] : [],
    ),
  );
  await assertActors(
    client,
    inputs.map((input) => input.actorUserId),
  );
  await assertAgentKeys(
    client,
    inputs.map((input) => input.agentKeyId),
  );

  const inserted = await client
    .insert(events)
    .values(
      inputs.map((input) => ({
        id: newId(),
        source: plugin,
        type: input.type,
        version: input.version,
        subjectType: input.subjectType ?? null,
        subjectId: input.subjectId ?? null,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        actorType: input.actorUserId ? ('user' as const) : ('plugin' as const),
        actorId: input.actorUserId ?? plugin,
        agentKeyId: input.agentKeyId ?? null,
        payload: input.payload,
        summary: input.summary ?? null,
        link: input.link ?? null,
        notify: input.notify ?? null,
        dedupeKey: input.dedupeKey ?? null,
        occurredAt: input.occurredAt ? new Date(input.occurredAt) : sql`now()`,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: events.id });

  return { published: inserted.length, duplicates: inputs.length - inserted.length };
};
