import { mcpServers, withOrg, withSystem } from '@erxes/core-db';
import { and, eq, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import { defineJob, defineSchedule } from '~/modules/jobs/jobs';
import { endsWithin, markNeedsAuth, renew } from './connection';
import { readSealed } from './credentials';
import { McpAuthError } from './remote';

const RENEW_WITHIN_SECONDS = 7 * 24 * 3600;

const keepSignedIn = async (orgId: string, id: string) => {
  const loaded = await withOrg(orgId, async (tx) => {
    const [row] = await tx
      .select()
      .from(mcpServers)
      .where(and(eq(mcpServers.id, id), eq(mcpServers.status, 'active')));

    return row ? { row, sealed: await readSealed(tx, row.secretId) } : null;
  });

  if (!loaded || !endsWithin(loaded.sealed, RENEW_WITHIN_SECONDS)) return;

  try {
    await renew(orgId, loaded);
  } catch (error) {
    if (!(error instanceof McpAuthError)) throw error;

    await markNeedsAuth(orgId, loaded, error.message);
  }
};

/** Renews one connector's sign-in when it ends soon. An outage retries, and leaves it signed in. */
export const mcpSignInJob = defineJob({
  queue: 'mcp.sign-in',
  payload: z.object({ serverId: z.string() }),
  retry: { attempts: 5, delay: 60, maxDelay: 3600 },
  forget: () => true,
  handle: (job) => keepSignedIn(job.orgId, job.payload.serverId),
});

/** Every day, a look at each OAuth connector, so one nobody uses for weeks stays signed in. */
export const mcpSignInsSchedule = defineSchedule({
  queue: 'mcp.sign-ins',
  cron: '20 2 * * *',
  run: () =>
    withSystem('mcp sign-ins', async (tx) => {
      const servers = await tx
        .select({ id: mcpServers.id, orgId: mcpServers.orgId })
        .from(mcpServers)
        .where(
          and(
            eq(mcpServers.auth, 'oauth'),
            eq(mcpServers.status, 'active'),
            isNotNull(mcpServers.secretId),
          ),
        );

      await mcpSignInJob.enqueueAll(
        tx,
        servers.map(({ id, orgId }) => ({
          orgId,
          payload: { serverId: id },
          dedupeKey: id,
        })),
      );
    }),
});
