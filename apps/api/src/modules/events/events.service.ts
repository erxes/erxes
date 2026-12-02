import {
  type ActivityTarget,
  CORE_EVENT_TYPES,
  type CoreEventName,
  type CursorQuery,
  type WithCorePayload,
} from '@erxes/core-contract';
import { actorOf, agentKeyOf, caller, type Db, events, newId } from '@erxes/core-db';
import { and, eq, like, sql } from 'drizzle-orm';
import type { ZodObject } from 'zod';
import { currentRunCause, currentImport } from '~/lib/causation';
import { keysetPage } from '~/lib/keyset';
import { deleteInBatches } from '~/lib/sequence';

type EventColumns = Pick<
  typeof events.$inferInsert,
  'subjectType' | 'subjectId' | 'entityType' | 'entityId' | 'dedupeKey'
>;

type CoreEventInput<T extends string> = EventColumns & { type: T } & (T extends CoreEventName
    ? WithCorePayload<T>
    : { payload?: Record<string, unknown> });

type EventRow = EventColumns & { type: string; payload?: Record<string, unknown> };

const PAYLOADS = new Map<string, ZodObject>(
  CORE_EVENT_TYPES.flatMap((item) => ('payload' in item ? [[item.type, item.payload]] : [])),
);

const checkedPayload = ({ type, payload = {} }: EventRow): Record<string, unknown> =>
  PAYLOADS.get(type)?.parse(payload) ?? payload;

const publishCore = async (client: Db, list: EventRow[]) => {
  if (!list.length) {
    return;
  }

  const cause = currentRunCause();
  const imported = currentImport();
  const actor = { ...actorOf(caller()), agentKeyId: agentKeyOf(caller()) };

  await client
    .insert(events)
    .values(
      list.map((input) => ({
        id: newId(),
        source: 'core',
        ...input,
        ...actor,
        payload: imported
          ? { ...checkedPayload(input), _import: { id: imported.importId, quiet: imported.quiet } }
          : checkedPayload(input),
        // Caused by an automation's action: that run, one level deeper.
        causedByRun: cause?.runId ?? null,
        depth: cause ? cause.depth + 1 : 0,
      })),
    )
    .onConflictDoNothing();
};

/**
 * Core publishes its own events (`core.customer.created`, …) in the same
 * transaction as the change, for automations and webhooks to come.
 */
export const publishCoreEvents = <T extends string>(
  client: Db,
  inputs: CoreEventInput<T> | CoreEventInput<T>[],
) => publishCore(client, Array.isArray(inputs) ? inputs : [inputs]);

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

export const listEvents = async (
  client: Db,
  query: CursorQuery & {
    source?: string;
    type?: string;
    subjectType?: ActivityTarget;
    subjectId?: string;
  },
) => {
  const filters = and(
    query.source ? eq(events.source, query.source) : undefined,
    query.type
      ? /[.*]$/.test(query.type)
        ? like(events.type, `${escapeLike(query.type.replace(/\*$/, ''))}%`)
        : eq(events.type, query.type)
      : undefined,
    query.subjectType ? eq(events.subjectType, query.subjectType) : undefined,
    query.subjectId ? eq(events.subjectId, query.subjectId) : undefined,
  );

  return keysetPage(
    client,
    {
      table: events,
      id: events.id,
      createdAt: events.createdAt,

      countCap: 10_000,
    },
    filters,
    query,
    (where, orderBy, limit) =>
      client
        .select()
        .from(events)
        .where(where)
        .orderBy(...orderBy)
        .limit(limit),
  );
};

// ─── Failed deliveries ──────────────────────────────────────────────────────

/** Each consumer's queue (`modules/events/consumers.ts`); the core_events insert trigger fills every `event.*` queue. */
export const EVENT_QUEUE_PREFIX = 'event.';

/**
 * Removes events older than the retention period. A consumer job whose event
 * is gone has nothing left to do and ends.
 */
export const pruneEvents = (client: Db, days: number, batchSize = 5000) =>
  deleteInBatches(100, batchSize, () =>
    client.execute(sql`
      delete from ${events} where id in (
        select id from ${events}
        where created_at < now() - make_interval(days => ${days})
        limit ${batchSize}
      )
    `),
  );
