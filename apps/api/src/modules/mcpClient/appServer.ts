import type { CatalogApp } from '@erxes/core-contract/mcpApps';
import { type Db, mcpServers, requestOrgId, secrets, withOrg } from '@erxes/core-db';
import { ORPCError } from '@orpc/server';
import { and, eq, sql } from 'drizzle-orm';
import { config } from '~/config';
import { notFound } from '~/http/errors';
import { recordAudit } from '~/modules/audit/audit.service';
import { openSecret } from '~/modules/secrets/vault';
import { ownedBy } from './access';
import { saveSealed, Sealed, type VaultConnection, vaultOf } from './credentials';
import { ensureRoom, insertServer, lockConnectors, synced } from './newServer';
import { visibleServer } from './queries';
import { forgetConnection } from './vaultApi';
import { VAULT_TOOLS } from './vaultTools';

interface AppOwner {
  app: CatalogApp;
  name: string;
  ownerId: string | null;
  /** The connector the sign-in renews; left out, it adds one. */
  reconnectId: string | undefined;
}

const urlOf = ({ slug }: CatalogApp) => `${config.integrations.one.apiUrl}/v1/passthrough#${slug}`;

/** The owner's connectors of one app, with their sign-ins. */
const connectorsOf = async (tx: Db, { app, ownerId }: AppOwner) =>
  (
    await tx
      .select({ id: mcpServers.id, name: mcpServers.name, secret: secrets })
      .from(mcpServers)
      .innerJoin(secrets, eq(secrets.id, mcpServers.secretId))
      .where(and(ownedBy(ownerId), eq(mcpServers.auth, 'vault'), eq(mcpServers.url, urlOf(app))))
  ).map(({ secret, ...row }) => ({
    ...row,
    secretId: secret.id,
    vault: vaultOf(Sealed.parse(JSON.parse(openSecret(secret)))),
  }));

/** The connector a reconnect names among its owner's of that app; null when a new one is added. */
const renewedOf = (
  own: Awaited<ReturnType<typeof connectorsOf>>,
  { reconnectId }: Pick<AppOwner, 'reconnectId'>,
) => {
  if (!reconnectId) return null;

  const renewed = own.find(({ id }) => id === reconnectId);

  if (!renewed) throw notFound('Connector');

  return renewed;
};

/** Refuses, before anyone signs in, an app past the owner's limit or a reconnect of no such app. */
export const ensureAppFits = (owner: AppOwner) =>
  withOrg(requestOrgId(), async (tx) => {
    if (!renewedOf(await connectorsOf(tx, owner), owner)) await ensureRoom(tx, owner.ownerId);
  });

const save = (owner: AppOwner, vault: VaultConnection) =>
  withOrg(requestOrgId(), async (tx) => {
    await lockConnectors(tx, owner.ownerId);

    const own = await connectorsOf(tx, owner);
    const same = own.find((row) => row.vault.vaultConnectionId === vault.vaultConnectionId);

    if (same) return { server: await visibleServer(tx, same.id), replaced: null };

    const renewed = renewedOf(own, owner);
    const { app, name, ownerId } = owner;

    if (!renewed) {
      const server = await insertServer(tx, {
        name,
        ownerId,
        tools: VAULT_TOOLS,
        url: urlOf(app),
        transport: 'vault',
        auth: 'vault',
        apps: [{ slug: app.slug, name: app.name, iconUrl: app.iconUrl }],
        iconUrl: app.iconUrl,
        sealed: vault,
      });

      return { server, replaced: null };
    }

    await saveSealed(tx, vault, renewed.secretId);

    await tx
      .update(mcpServers)
      .set({ ...synced({ tools: VAULT_TOOLS, instructions: null }), updatedAt: sql`now()` })
      .where(eq(mcpServers.id, renewed.id));

    await recordAudit(tx, {
      action: 'mcp_server.updated',
      targetType: 'mcp_server',
      targetId: renewed.id,
      targetLabel: renewed.name,
      metadata: { status: 'active', auth: 'vault' },
    });

    return { server: await visibleServer(tx, renewed.id), replaced: renewed.vault };
  });

/**
 * Saves a sign-in the app service holds as its owner's connector. The same sign-in saved again, at
 * once or later, answers with the connector it already has.
 */
export const saveApp = async (owner: AppOwner, vault: VaultConnection) => {
  const { server, replaced } = await save(owner, vault).catch(async (error: unknown) => {
    // Turned down for good, such as past the limit: nothing here would ever use this sign-in.
    if (error instanceof ORPCError) await forgetConnection(vault);

    throw error;
  });

  if (replaced) await forgetConnection(replaced);

  return server;
};
