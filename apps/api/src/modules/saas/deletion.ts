import { entitlements, files, organizations, withOrg, withSystem } from '@erxes/core-db';
import { count, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { repeatWhile } from '~/lib/sequence';
import { logger } from '~/logger';
import { purgeDeletedFiles } from '~/modules/files/cleanup';
import { defineJob } from '~/modules/jobs/jobs';
import { forgetEntitlements } from './entitlements';

const log = logger.child({ component: 'saas' });

/** 500 files a round: 100 000 files an attempt; a larger workspace finishes on the next one. */
const FILE_ROUNDS = 200;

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
  const [org] = await withOrg(orgId, (tx) =>
    tx.select({ id: organizations.id }).from(organizations).limit(1),
  );

  // An earlier attempt finished.
  if (!org) return;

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
 * Deletes a workspace erxes.io deleted: its stored files, its rows in plugin tables, its data
 * extension schema and the organisation, whose cascade takes the rest. Safe to run again.
 */
export const workspaceDeletionJob = defineJob({
  queue: 'saas.workspace.delete',
  payload: z.object({}),
  timeoutSeconds: 3600,
  concurrency: 1,
  handle: ({ orgId }) => purgeWorkspace(orgId),
});

/**
 * erxes.io deleted the organisation: nobody gets in from now on, its subdomain is free for a new
 * one, and the job deletes the workspace. False when there is no such workspace (deleted before).
 */
export const startWorkspaceDeletion = async (orgId: string) => {
  const found = await withSystem('saas: delete a workspace', async (tx) => {
    const [org] = await withOrg(orgId, (scoped) =>
      scoped
        .update(organizations)
        .set({ deletedAt: sql`coalesce(${organizations.deletedAt}, now())` })
        .returning({ subdomain: organizations.subdomain }),
    );

    if (!org) return false;

    log.info({ orgId, subdomain: org.subdomain }, 'workspace deletion started');

    await tx
      .insert(entitlements)
      .values({ orgId, orgStatus: 'inactive', fetchedAt: new Date(0) })
      .onConflictDoUpdate({ target: entitlements.orgId, set: { orgStatus: 'inactive' } });

    await workspaceDeletionJob.enqueue(tx, {
      orgId,
      payload: {},
      dedupeKey: `saas.workspace.delete:${orgId}`,
    });

    return true;
  });

  forgetEntitlements(orgId);

  return found;
};
