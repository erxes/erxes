import { caller, mcpServers, requestOrgId, withOrg } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { loadServer } from './connection';
import { authHeaders, saveSealed } from './credentials';
import {
  authorizationUrl,
  callbackUrl,
  exchangeCode,
  newState,
  registerErxes,
  serverMcpClient,
  type State,
} from './oauth';
import { editableServer } from './queries';
import { discoverMcpIcon } from './icon';
import { listTools, serverInfoOf, withClient } from './remote';

const registered = async (id: string, redirectUri: string) => {
  const loaded = await withOrg(requestOrgId(), (tx) => editableServer(tx, id));
  const meta = loaded.row.oauthMeta;

  if (loaded.row.auth !== 'oauth' || !meta) {
    throw fail('NOT_SET_UP', 'This connector does not sign in with OAuth');
  }

  const server = serverMcpClient(meta);

  if (server) return { ...meta, clientId: server.clientId };

  if (meta.clientId) return { ...meta, clientId: meta.clientId };

  const { registrationEndpoint } = meta;

  if (!registrationEndpoint) {
    throw fail('NOT_SET_UP', "Add the client id from the server's developer settings");
  }

  const client = await registerErxes({ ...meta, registrationEndpoint }, redirectUri).catch(
    (error: unknown) => {
      throw fail('MCP_REFUSED', `The server refused to register erxes: ${String(error)}`);
    },
  );

  const next = { ...meta, clientId: client.clientId, dynamicClient: true };

  await withOrg(requestOrgId(), async (tx) => {
    const secretId = await saveSealed(
      tx,
      { ...loaded.sealed, clientSecret: client.clientSecret },
      loaded.row.secretId,
    );

    await tx
      .update(mcpServers)
      .set({ oauthMeta: next, secretId, updatedAt: sql`now()` })
      .where(eq(mcpServers.id, id));
  });

  return next;
};

export const authorizeServer = async (id: string, returnTo?: string) => {
  const redirectUri = await withOrg(requestOrgId(), callbackUrl);
  const meta = await registered(id, redirectUri);

  const state = newState({
    orgId: requestOrgId(),
    userId: caller('user').userId,
    serverId: id,
    returnTo,
  });

  return { url: authorizationUrl(meta, redirectUri, state) };
};

export const finishSignIn = async (state: State, code: string, iss: string | undefined) => {
  const { loaded, redirectUri } = await withOrg(state.orgId, async (tx) => ({
    loaded: await loadServer(tx, state.serverId),
    redirectUri: await callbackUrl(tx),
  }));

  const { row } = loaded;

  if (!row.oauthMeta) throw new Error(`MCP connector ${row.id} has no OAuth sign-in`);

  const sealed = await exchangeCode(row.oauthMeta, loaded.sealed, {
    code,
    ...(iss ? { iss } : {}),
    state,
    redirectUri,
  });

  const { tools, info } = await withClient(
    { url: row.url, headers: authHeaders('oauth', sealed) },
    async (client) => ({ tools: await listTools(client), info: serverInfoOf(client) }),
  );

  const iconUrl = row.iconUrl ? null : await discoverMcpIcon(row.url, info);

  await withOrg(state.orgId, async (tx) => {
    const { row: current } = await loadServer(tx, row.id);

    if (current.url !== row.url || current.auth !== 'oauth') return;

    const icon = iconUrl && !current.iconUrl ? { iconUrl } : {};
    const secretId = await saveSealed(tx, sealed, current.secretId);

    await tx
      .update(mcpServers)
      .set({
        secretId,
        status: 'active',
        tools,
        toolsSyncedAt: new Date(),
        lastError: null,
        ...icon,
        updatedAt: sql`now()`,
      })
      .where(eq(mcpServers.id, row.id));
  });

  return row.id;
};
