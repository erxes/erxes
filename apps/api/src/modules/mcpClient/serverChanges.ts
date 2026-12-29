import type { McpServerChanges } from '@erxes/core-contract/mcpServers';
import { mcpServers, requestOrgId, withOrg } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { recordAudit } from '~/modules/audit/audit.service';
import { type Loaded, lockedServer, markNeedsAuth, withServer } from './connection';
import { authHeaders, type Sealed, saveSealed, type ServerRow, vaultOf } from './credentials';
import { discoverMcpIcon } from './icon';
import { getServer, inspect, invalid, oauthMetaFor, sealedOf } from './mcpServers.service';
import { synced } from './newServer';
import { serverMcpClient } from './oauth';
import { editableServer, visibleServer } from './queries';
import { McpAuthError, McpReachError, readServer, type ServerInfo } from './remote';
import { connectionHeld } from './vaultApi';
import { VAULT_TOOLS } from './vaultTools';

type Row = Partial<Omit<ServerRow, 'id' | 'orgId'>>;

interface Write {
  row: Row;
  sealed: Sealed | null;
}

const saveChanges = (id: string, plan: (before: ServerRow) => Write | null) =>
  withOrg(requestOrgId(), async (tx) => {
    await lockedServer(tx, id);

    const { row: before } = await editableServer(tx, id);
    const write = plan(before);

    if (!write) return visibleServer(tx, id);

    const { row, sealed } = write;
    const secretId = sealed ? await saveSealed(tx, sealed, before.secretId) : before.secretId;

    await tx
      .update(mcpServers)
      .set({ ...row, secretId, updatedAt: sql`now()` })
      .where(eq(mcpServers.id, id));

    await recordAudit(tx, {
      action: 'mcp_server.updated',
      targetType: 'mcp_server',
      targetId: id,
      targetLabel: row.name ?? before.name,
      metadata: { status: row.status ?? before.status, auth: row.auth ?? before.auth },
    });

    return visibleServer(tx, id);
  });

const oauthChanges = async (loaded: Loaded, input: McpServerChanges, url: string) => {
  const { row } = loaded;
  const signIn = url !== row.url || row.auth !== 'oauth';
  const client = input.clientId !== undefined || input.clientSecret !== undefined;

  if (signIn || client) {
    const own = row.oauthMeta?.dynamicClient && url !== row.url ? null : row.oauthMeta?.clientId;
    const meta = await oauthMetaFor(url, input.clientId ?? own ?? undefined);

    const sameClient = input.clientId === undefined || input.clientId === row.oauthMeta?.clientId;

    const clientSecret =
      input.clientSecret ?? (signIn || !sameClient ? undefined : loaded.sealed.clientSecret);

    return {
      row: {
        url,
        auth: 'oauth' as const,
        oauthMeta: meta,
        status: 'needs_auth' as const,
        tools: [],
        instructions: null,
      },
      sealed: serverMcpClient(meta) ? {} : { clientSecret },
    };
  }

  if (input.enabled && row.status === 'disabled') {
    return {
      row: { status: loaded.sealed.accessToken ? ('active' as const) : ('needs_auth' as const) },
      sealed: null,
    };
  }

  return { row: {}, sealed: null };
};

const keyChanges = async (loaded: Loaded, input: McpServerChanges, url: string) => {
  const { row } = loaded;
  const auth = input.auth ?? row.auth;

  if (auth === 'oauth') return oauthChanges(loaded, input, url);

  const given = input.bearerToken !== undefined || input.headers !== undefined;
  const sealed = given || auth !== row.auth ? sealedOf({ ...input, auth }) : loaded.sealed;
  const verify = given || auth !== row.auth || url !== row.url || input.enabled === true;

  if (!verify) return { row: {}, sealed: null };

  const found = await inspect({ url, headers: authHeaders(auth, sealed) });

  return {
    row: { url, auth, ...synced(found) },
    sealed: given || auth !== row.auth ? sealed : null,
    info: found.info,
  };
};

const updateApp = ({ id, name, enabled, ...given }: McpServerChanges) => {
  const [field] = Object.keys(given);

  if (field)
    throw invalid(field, 'An app has no address or credentials to change: connect it again');

  return saveChanges(id, ({ status }) => ({
    row: {
      ...(name ? { name } : {}),
      ...(enabled === false ? { status: 'disabled' } : {}),
      ...(enabled && status === 'disabled' ? { status: 'active' } : {}),
    },
    sealed: null,
  }));
};

export const updateServer = async (input: McpServerChanges) => {
  const loaded = await withOrg(requestOrgId(), (tx) => editableServer(tx, input.id));

  if (loaded.row.transport === 'vault') return updateApp(input);

  const url = input.url ?? loaded.row.url;
  const name = input.name ? { name: input.name } : {};

  if (input.enabled === false) {
    return saveChanges(input.id, () => ({ row: { ...name, status: 'disabled' }, sealed: null }));
  }

  const changes = await keyChanges(loaded, input, url);
  const info = 'info' in changes ? changes.info : null;

  const icon =
    url !== loaded.row.url || !loaded.row.iconUrl
      ? { iconUrl: await discoverMcpIcon(url, info) }
      : {};

  return saveChanges(input.id, (before) =>
    input.url === undefined && before.url !== loaded.row.url
      ? { row: name, sealed: null }
      : { row: { ...name, ...changes.row, ...icon }, sealed: changes.sealed },
  );
};

const iconFor = async (row: ServerRow, info: ServerInfo | null) =>
  row.iconUrl ? {} : { iconUrl: await discoverMcpIcon(row.url, info) };

const failSync = async (used: Loaded, error: unknown) => {
  const { row } = used;
  const message = error instanceof Error ? error.message : String(error);

  if (error instanceof McpAuthError && row.auth === 'oauth') {
    await markNeedsAuth(requestOrgId(), used, message);

    throw fail('MCP_REFUSED', 'The sign-in expired: reconnect');
  }

  await withOrg(requestOrgId(), (tx) =>
    tx.update(mcpServers).set({ lastError: message }).where(eq(mcpServers.id, row.id)),
  );

  if (error instanceof McpReachError) throw fail('MCP_UNREACHABLE', message);

  if (error instanceof McpAuthError) throw fail('MCP_REFUSED', message);

  throw error;
};

/** What a sync saves over the row as it is now: a connector turned off, even meanwhile, stays off. */
const syncedRow = (before: ServerRow, found: Parameters<typeof synced>[0]): Row => ({
  ...synced(found),
  ...(before.status === 'disabled' ? { status: 'disabled' } : {}),
});

const syncApp = async (loaded: Loaded) => {
  const { id } = loaded.row;

  const isHeld = await connectionHeld(vaultOf(loaded.sealed)).catch((error: unknown) =>
    failSync(loaded, error),
  );

  if (!isHeld) {
    await markNeedsAuth(requestOrgId(), loaded, 'The sign-in was removed: connect the app again');

    return getServer(id);
  }

  return saveChanges(id, (before) => ({
    row: syncedRow(before, { tools: VAULT_TOOLS, instructions: null }),
    sealed: null,
  }));
};

export const syncServer = async (id: string) => {
  const loaded = await withOrg(requestOrgId(), (tx) => editableServer(tx, id));
  const { row } = loaded;

  if (row.transport === 'vault') return syncApp(loaded);

  if (row.auth === 'oauth' && !loaded.sealed.accessToken) {
    throw fail('NOT_SET_UP', 'Sign in to this server first');
  }

  const found = await withServer(requestOrgId(), loaded, readServer).catch((error: unknown) =>
    failSync(loaded, error),
  );

  const icon = await iconFor(row, found.info);

  return saveChanges(id, (before) =>
    before.url !== row.url || before.auth !== row.auth
      ? null
      : { row: { ...syncedRow(before, found), ...icon }, sealed: null },
  );
};
