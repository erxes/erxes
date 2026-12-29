import { caller, type Db, mcpServers, newId, requestOrgId } from '@erxes/core-db';
import { count } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { lockKeys } from '~/lib/locks';
import { recordAudit } from '~/modules/audit/audit.service';
import { ownedBy } from './access';
import { type Sealed, saveSealed, type ServerRow } from './credentials';
import { freeSlug, visibleServer } from './queries';

const ORG_CONNECTORS = 20;

const PERSONAL_CONNECTORS = 10;

/** One at a time adds to an owner's connectors: the rest wait and see what it added. */
export const lockConnectors = (tx: Db, ownerId: string | null) =>
  lockKeys(tx, [`mcp-servers:${requestOrgId()}:${ownerId ?? 'org'}`]);

export const ensureRoom = async (tx: Db, ownerId: string | null) => {
  await lockConnectors(tx, ownerId);

  const [held] = await tx.select({ total: count() }).from(mcpServers).where(ownedBy(ownerId));
  const max = ownerId ? PERSONAL_CONNECTORS : ORG_CONNECTORS;

  if ((held?.total ?? 0) >= max) {
    throw fail(
      'LIMIT_EXCEEDED',
      ownerId
        ? `You can hold ${max} personal connectors; remove one first`
        : `The organisation can hold ${max} connectors; remove one first`,
    );
  }
};

/** A connector that works, with the tools it has now. */
export const synced = ({ tools, instructions }: Pick<ServerRow, 'tools' | 'instructions'>) => ({
  tools,
  instructions,
  toolsSyncedAt: new Date(),
  lastError: null,
  status: 'active' as const,
});

type NewServer = Pick<ServerRow, 'name' | 'url' | 'transport' | 'auth' | 'ownerId'> &
  Partial<
    Pick<ServerRow, 'status' | 'oauthMeta' | 'tools' | 'instructions' | 'iconUrl' | 'apps'>
  > & { sealed: Sealed };

export const insertServer = async (tx: Db, { sealed, ...server }: NewServer) => {
  await ensureRoom(tx, server.ownerId);

  const id = newId();
  const { name, url, auth, ownerId, status = 'active', apps: [app] = [] } = server;

  await tx.insert(mcpServers).values({
    ...server,
    id,
    slug: await freeSlug(tx, name),
    secretId: await saveSealed(tx, sealed, null),
    toolsSyncedAt: status === 'active' ? new Date() : null,
    createdBy: caller('user').userId,
  });

  await recordAudit(tx, {
    action: 'mcp_server.created',
    targetType: 'mcp_server',
    targetId: id,
    targetLabel: name,
    metadata: { ...(app ? { app: app.slug } : { url }), auth, scope: ownerId ? 'personal' : 'org' },
  });

  return visibleServer(tx, id);
};
