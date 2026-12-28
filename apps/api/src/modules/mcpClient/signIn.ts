import { caller, mcpServers, requestOrgId, users, withOrg } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { connectedApps, savedApps } from './apps';
import { type Loaded, loadServer, lockedServer, openServer } from './connection';
import { saveSealed } from './credentials';
import {
  authorizationUrl,
  callbackUrl,
  exchangeCode,
  newState,
  serverMcpClient,
  type State,
} from './oauth';
import { oneFragment, oneSignInParams, type OpenApp } from './oneConnect';
import { signInRefused, testSignIn } from './registeredApp';
import { editableServer } from './queries';
import { discoverMcpIcon } from './icon';
import { readServer } from './remote';

const registered = async (loaded: Loaded, redirectUri: string) => {
  const { id } = loaded.row;
  const meta = loaded.row.oauthMeta;

  if (loaded.row.auth !== 'oauth' || !meta) {
    throw fail('NOT_SET_UP', 'This connector does not sign in with OAuth');
  }

  const server = serverMcpClient(loaded.row.url, meta);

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

    if (locked.oauthMeta && kept && (kept !== meta.clientId || locked.status !== 'needs_auth')) {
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

export const authorizeServer = async ({
  id,
  returnTo,
  ...open
}: OpenApp & { id: string; returnTo?: string }) => {
  const { userId } = caller('user');

  const { loaded, redirectUri, email } = await withOrg(requestOrgId(), async (tx) => {
    const [member] = await tx
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId));

    return {
      loaded: await editableServer(tx, id),
      redirectUri: await callbackUrl(tx),
      email: member?.email ?? '',
    };
  });

  const meta = await registered(loaded, redirectUri);
  const state = newState({ orgId: requestOrgId(), userId, serverId: id, returnTo });

  const url = authorizationUrl(meta, redirectUri, state, oneSignInParams(loaded.row, email));
  const fragment = oneFragment(loaded.row, open);

  return { url: fragment ? `${url}#${fragment}` : url };
};

export const finishSignIn = async (state: State, code: string, iss: string | undefined) => {
  const { loaded, redirectUri } = await withOrg(state.orgId, async (tx) => ({
    loaded: await loadServer(tx, state.serverId),
    redirectUri: await callbackUrl(tx),
  }));

  const { row } = loaded;

  if (!row.oauthMeta) throw new Error(`MCP connector ${row.id} has no OAuth sign-in`);

  const sealed = await exchangeCode(
    { url: row.url, meta: row.oauthMeta, sealed: loaded.sealed },
    { code, ...(iss ? { iss } : {}), state, redirectUri },
  );

  const { tools, instructions, info } = await openServer({ row, sealed }, readServer);

  const [apps, iconUrl] = await Promise.all([
    savedApps(row, () => connectedApps(sealed)),
    row.iconUrl ? null : discoverMcpIcon(row.url, info),
  ]);

  await withOrg(state.orgId, async (tx) => {
    const current = await lockedServer(tx, row.id);

    const moved =
      current.url !== row.url ||
      current.auth !== 'oauth' ||
      current.oauthMeta?.clientId !== row.oauthMeta?.clientId;

    if (moved) throw fail('NOT_SET_UP', 'This connector changed: sign in again');

    const icon = iconUrl && !current.iconUrl ? { iconUrl } : {};
    const secretId = await saveSealed(tx, sealed, current.secretId);

    await tx
      .update(mcpServers)
      .set({
        secretId,
        status: 'active',
        tools,
        instructions,
        toolsSyncedAt: new Date(),
        lastError: null,
        ...icon,
        ...apps,
        updatedAt: sql`now()`,
      })
      .where(eq(mcpServers.id, row.id));
  });

  return row.id;
};
