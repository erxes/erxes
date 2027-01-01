import type { CursorQuery, MarkReadInput, Notification } from '@erxes/core-contract';
import { caller, type Db, notifications } from '@erxes/core-db';
import { and, count, eq, inArray, isNotNull, isNull, like, sql } from 'drizzle-orm';
import { notFound } from '~/http/errors';
import { unique } from '~/lib/contacts';
import { keysetPage } from '~/lib/keyset';
import { deleteInBatches } from '~/lib/sequence';

/** The member's own notifications. */
export const mine = () => eq(notifications.userId, caller('user').userId);

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

/** A kind ending in `.` or `*` matches every kind under it. */
const kindFilter = (kind: string) =>
  /[.*]$/.test(kind)
    ? like(notifications.kind, `${escapeLike(kind.replace(/\*$/, ''))}%`)
    : eq(notifications.kind, kind);

export const listNotifications = async (
  client: Db,
  query: CursorQuery & {
    unread?: boolean;
    source?: string;
    priority?: Notification['priority'];
    kind?: string;
  },
) => {
  const filters = and(
    query.unread === true ? isNull(notifications.readAt) : undefined,
    query.unread === false ? isNotNull(notifications.readAt) : undefined,
    query.source ? eq(notifications.source, query.source) : undefined,
    query.priority ? eq(notifications.priority, query.priority) : undefined,
    query.kind ? kindFilter(query.kind) : undefined,
  );

  return keysetPage(
    client,
    {
      table: notifications,
      id: notifications.id,
      createdAt: notifications.createdAt,
      scope: mine(),
    },
    filters,
    query,
    (where, orderBy, limit) =>
      client
        .select()
        .from(notifications)
        .where(where)
        .orderBy(...orderBy)
        .limit(limit),
  );
};

/**
 * Unread notifications, in total and per inbox (`core` and each plugin);
 * with `source`, only that plugin's inbox.
 */
export const unreadCount = async (client: Db, source?: string) => {
  const rows = await client
    .select({ source: notifications.source, count: count() })
    .from(notifications)
    .where(
      and(
        mine(),
        isNull(notifications.readAt),
        source ? eq(notifications.source, source) : undefined,
      ),
    )
    .groupBy(notifications.source);

  const bySource = Object.fromEntries(rows.map((row) => [row.source, row.count]));

  return { count: rows.reduce((total, row) => total + row.count, 0), bySource };
};

/** Marks the given (or all) of the member's notifications read or unread. */
export const markRead = async (client: Db, input: MarkReadInput) => {
  if (input.ids && !input.ids.length) {
    return { updated: 0 };
  }

  const result = await client
    .update(notifications)
    .set({ readAt: input.read ? sql`now()` : null })
    .where(
      and(
        mine(),
        input.ids ? inArray(notifications.id, unique(input.ids)) : undefined,
        input.source ? eq(notifications.source, input.source) : undefined,
        input.read ? isNull(notifications.readAt) : isNotNull(notifications.readAt),
      ),
    );

  return { updated: result.rowCount ?? 0 };
};

/** Marks the member's notifications of one kind about a record read. */
export const markRecordRead = (
  client: Db,
  about: Pick<Notification, 'kind' | 'entityType' | 'entityId'>,
) =>
  client
    .update(notifications)
    .set({ readAt: sql`now()` })
    .where(
      and(
        mine(),
        isNull(notifications.readAt),
        eq(notifications.kind, about.kind),
        eq(notifications.entityType, about.entityType ?? ''),
        eq(notifications.entityId, about.entityId ?? ''),
      ),
    );

export const removeNotification = async (client: Db, id: string) => {
  const result = await client.delete(notifications).where(and(mine(), eq(notifications.id, id)));

  if (!result.rowCount) {
    throw notFound('Notification');
  }

  return { ok: true as const };
};

const PRUNE_BATCH = 5000;

/** Deletes read notifications past the retention period (all organisations). */
export const pruneNotifications = (client: Db, days: number) =>
  deleteInBatches(200, PRUNE_BATCH, () =>
    client.execute(sql`
      delete from ${notifications} where id in (
        select id from ${notifications}
        where read_at is not null and read_at < now() - make_interval(days => ${days})
        limit ${PRUNE_BATCH}
      )
    `),
  );
