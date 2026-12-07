import { caller, type Db, mcpServers, requestOrgId, withOrg } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { loadServer } from './connection';
import { authHeaders, saveSealed } from './credentials';
import {
  authorizationUrl,
  callbackUrl,
  exchangeCode,
  newState,
  serverMcpClient,
  type State,
} from './oauth';
import { signInRefused, testSignIn } from './registeredApp';
import { editableServer } from './queries';
import { discoverMcpIcon } from './icon';
import { listTools, serverInfoOf, withClient } from './remote';

const lockedServer = async (tx: Db, id: string) => {
  const [locked] = await tx
    .select()
    .from(mcpServers)
    .where(eq(mcpServers.id, id))
    .limit(1)
    .for('update');

  if (!locked) throw notFound('MCP connector');

  return locked;
};

const registered = async (id: string, redirectUri: string) => {
  const loaded = await withOrg(requestOrgId(), (tx) => editableServer(tx, id));
  const meta = loaded.row.oauthMeta;

  if (loaded.row.auth !== 'oauth' || !meta) {
    throw fail('NOT_SET_UP', 'This connector does not sign in with OAuth');
  }

  const server = serverMcpClient(meta);

  if (server) return { ...meta, clientId: server.clientId };

  const own = meta.clientId ? { ...meta, clientId: meta.clientId } : null;

  if (own && !meta.dynamicClient) return own;

  const test = await testSignIn(meta, redirectUri);

  if (!test.ready) {
    if (own) return own;

    throw signInRefused(test.refused);
  }

  const { app } = test;

  if (own && (own.clientId === app.clientId || loaded.row.status !== 'needs_auth')) return own;

  const next = { ...meta, clientId: app.clientId, dynamicClient: true };

  return withOrg(requestOrgId(), async (tx) => {
    const locked = await lockedServer(tx, id);

    if (locked.url !== loaded.row.url) {
      throw fail('NOT_SET_UP', 'This connector changed: sign in again');
    }

    const kept = locked.oauthMeta?.clientId;

    if (locked.oauthMeta && kept && locked.status !== 'needs_auth') {
      return { ...locked.oauthMeta, clientId: kept };
    }

    const secretId = await saveSealed(tx, { clientSecret: app.clientSecret }, locked.secretId);

    await tx
      .update(mcpServers)
      .set({ oauthMeta: next, secretId, updatedAt: sql`now()` })
      .where(eq(mcpServers.id, id));

    return next;
  });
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
    const current = await lockedServer(tx, row.id);

    const moved =
      current.url !== row.url ||
      current.auth !== 'oauth' ||
      current.oauthMeta?.clientId !== row.oauthMeta?.clientId;

    if (moved) return;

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
