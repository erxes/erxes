import {
  type Db,
  fileBuckets,
  files,
  secrets,
  type Transaction,
  withOrg,
  withSystem,
} from '@erxes/core-db';
import { and, eq, inArray, lt, sql } from 'drizzle-orm';
import { inOrder } from '~/lib/sequence';
import { logger } from '~/logger';
import { withSecret } from '~/modules/secrets/vault';
import { bucketAndSecret, storeWith } from './bucket';

const log = logger.child({ component: 'files' });

/** A system scope across organisations, or only `orgId`'s. */
const scopeOf = <T>(
  reason: string,
  orgId: string | undefined,
  fn: (tx: Transaction) => Promise<T>,
) => (orgId === undefined ? withSystem(reason, fn) : withOrg(orgId, fn));

/**
 * Finishes deletions: removes the bytes of `deleting` files, then their rows.
 * Storage is called between two short scopes, never inside one. A storage
 * failure leaves the tombstone for the next run. All organisations, or only
 * `orgId` (a workspace being deleted).
 */
export const purgeDeletedFiles = async (olderThanSeconds = 0, orgId?: string) => {
  const rows = await scopeOf('files: deletions to purge', orgId, (tx) =>
    tx
      .select({ id: files.id, key: files.key, storage: files.storage, ...bucketAndSecret })
      .from(files)
      .leftJoin(fileBuckets, eq(fileBuckets.orgId, files.orgId))
      .leftJoin(secrets, eq(secrets.id, fileBuckets.secretId))
      .where(
        and(
          eq(files.status, 'deleting'),
          lt(files.updatedAt, sql`now() - make_interval(secs => ${olderThanSeconds})`),
        ),
      )
      .limit(500),
  );

  const removed: string[] = [];

  // One object at a time: the store never gets 500 deletes at once.
  await inOrder(rows, async (row) => {
    try {
      await storeWith(row.storage, withSecret(row.bucket, row.secret)).remove(row.key);
      removed.push(row.id);
    } catch (error) {
      log.error({ key: row.key, err: error }, 'could not delete stored file; will retry');
    }
  });

  if (!removed.length) return 0;

  const deleted = await scopeOf('files: purge rows', orgId, (tx) =>
    tx
      .delete(files)
      .where(and(inArray(files.id, removed), eq(files.status, 'deleting')))
      .returning({ id: files.id }),
  );

  return deleted.length;
};

/**
 * Unfinished uploads past their time are claimed (`pending` → `deleting`, a
 * conditional update a completion in progress blocks); `purgeDeletedFiles`
 * removes them after.
 */
export const pruneUploads = async (client: Db, hours: number) => {
  const claimed = await client.execute(sql`
    update ${files} set status = 'deleting', updated_at = now()
    where id in (
      select id from ${files}
      where status = 'pending' and created_at < now() - make_interval(hours => ${hours})
      limit 500
      for update skip locked
    )
  `);

  return claimed.rowCount ?? 0;
};

export const pruneServerFiles = async (client: Db, source: string, days: number) => {
  const claimed = await client.execute(sql`
    update ${files} set status = 'deleting', updated_at = now()
    where id in (
      select id from ${files}
      where source = ${source} and status = 'ready'
        and created_at < now() - make_interval(days => ${days})
      limit 500
      for update skip locked
    )
  `);

  return claimed.rowCount ?? 0;
};
