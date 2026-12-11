import { entitlements, files, organizations, withOrg, withSystem } from '@erxes/core-db';
import { and, count, gt, isNotNull, lte, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { fail } from '~/http/errors';
import { repeatWhile } from '~/lib/sequence';
import { logger } from '~/logger';
import { purgeDeletedFiles } from '~/modules/files/cleanup';
import { defineJob } from '~/modules/jobs/jobs';
import { forgetEntitlements } from './entitlements';

const log = logger.child({ component: 'saas' });

/** How long erxes.io may restore a deleted workspace before it is removed for good. */
const RESTORE_WINDOW = '30 days';

/** 500 files a round: 100 000 files an attempt; a larger workspace finishes on the next one. */
const FILE_ROUNDS = 200;

const deletionKey = (orgId: string) => `saas.workspace.delete:${orgId}`;

/** Stored files first: their bytes go before the rows that name them. */
const purgeFiles = async (orgId: string) => {
  await withOrg(orgId, (tx) =>
    tx
      .update(files)
      .set({ status: 'deleting', updatedAt: sql`now()` })
      .where(ne(files.status, 'deleting')),
  );

  await repeatWhile(FILE_ROUNDS, async () => (await purgeDeletedFiles(0, orgId)) > 0);

  const [left] = await withOrg(orgId, (tx) => tx.select({ files: count() }).from(files));

  if (left?.files) throw new Error(`${left.files} stored files are not deleted yet`);
};

const purgeWorkspace = async (orgId: string) => {
  // Only a workspace still deleted and due: restored, deleted again later, or gone is a no-op.
  // Restoring needs `purge_at` in the future, so once this matches, nothing can restore it.
  const [due] = await withOrg(orgId, (tx) =>
    tx
      .select({ id: organizations.id })
      .from(organizations)
      .where(and(isNotNull(organizations.deletedAt), lte(organizations.purgeAt, sql`now()`)))
      .limit(1),
  );

  if (!due) return;

  await purgeFiles(orgId);

  const pluginRows = await withSystem('saas: delete a workspace', async (tx) => {
    // One transaction for all of it: a large workspace takes longer than a request may.
    await tx.execute(sql`set local statement_timeout = '30min'`);

    const result = await tx.execute<{ rows: number }>(
      sql`select core_purge_organization(${orgId}) as rows`,
    );

    return result.rows[0]?.rows ?? 0;
  });

  forgetEntitlements(orgId);
  log.info({ orgId, pluginRows }, 'workspace deleted');
};

/**
 * Deletes a workspace erxes.io deleted, once its restore window ends: its stored files, its rows
 * in plugin tables, its data extension schema and the organisation, whose cascade takes the
 * rest. Safe to run again.
 */
export const workspaceDeletionJob = defineJob({
  queue: 'saas.workspace.delete',
  payload: z.object({}),
  timeoutSeconds: 3600,
  concurrency: 1,
  handle: ({ orgId }) => purgeWorkspace(orgId),
});

/**
 * erxes.io deleted the organisation: nobody gets in from now on, and the job removes it when the
 * restore window ends, or at once with `now` (asking again with `now` cuts a window short).
 * Null when there is no such workspace (removed before).
 */
export const startWorkspaceDeletion = async (orgId: string, { now }: { now: boolean }) => {
  const deleted = await withSystem('saas: delete a workspace', async (tx) => {
    const [org] = await withOrg(orgId, (scoped) =>
      scoped
        .update(organizations)
        .set({
          deletedAt: sql`coalesce(${organizations.deletedAt}, now())`,
          purgeAt: now
            ? sql`now()`
            : sql`coalesce(${organizations.purgeAt}, now() + ${RESTORE_WINDOW}::interval)`,
        })
        .returning({
          subdomain: organizations.subdomain,
          deletedAt: organizations.deletedAt,
          purgeAt: organizations.purgeAt,
        }),
    );

    if (!org?.deletedAt || !org.purgeAt) return null;

    log.info({ orgId, subdomain: org.subdomain, purgeAt: org.purgeAt }, 'workspace deleted');

    await tx
      .insert(entitlements)
      .values({ orgId, orgStatus: 'inactive', fetchedAt: new Date(0) })
      .onConflictDoUpdate({ target: entitlements.orgId, set: { orgStatus: 'inactive' } });

    await workspaceDeletionJob.enqueueAt(tx, {
      orgId,
      payload: {},
      dedupeKey: deletionKey(orgId),
      runAt: org.purgeAt,
    });

    return { deletedAt: org.deletedAt, purgeAt: org.purgeAt };
  });

  forgetEntitlements(orgId);

  return deleted;
};

/**
 * Undoes a deletion within its restore window: the workspace opens again as it was. Its waiting
 * job finds nothing to do. RESTORE_TOO_LATE once the window ended, NOT_FOUND once it is gone, and
 * TAKEN when another workspace has its subdomain now.
 */
export const restoreWorkspace = async (orgId: string) => {
  const state = await withOrg(orgId, async (tx) => {
    const [org] = await tx
      .select({ deletedAt: organizations.deletedAt })
      .from(organizations)
      .limit(1);

    if (!org) return 'gone';

    // Not deleted: nothing to undo.
    if (!org.deletedAt) return 'open';

    const [restored] = await tx
      .update(organizations)
      .set({ deletedAt: null, purgeAt: null, updatedAt: sql`now()` })
      .where(gt(organizations.purgeAt, sql`now()`))
      .returning({ id: organizations.id });

    if (!restored) return 'too late';

    await tx.update(entitlements).set({ orgStatus: 'active' });

    return 'restored';
  });

  forgetEntitlements(orgId);

  if (state === 'gone') throw fail('NOT_FOUND', 'No such workspace');

  if (state === 'too late') {
    throw fail('RESTORE_TOO_LATE', 'Its restore window ended: it is being removed');
  }

  if (state === 'restored') log.info({ orgId }, 'workspace restored');
};
