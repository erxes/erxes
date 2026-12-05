import type { McpProbe, NewMcpServer } from '@erxes/core-contract/mcpServers';
import {
  apiKeys,
  caller,
  type McpOAuthMeta,
  type McpTool,
  mcpServers,
  newId,
  requestOrgId,
  withOrg,
} from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { recordAudit } from '~/modules/audit/audit.service';
import { ownerFor } from './access';
import { authHeaders, type Sealed, saveSealed } from './credentials';
import { callbackUrl, discoverOAuth } from './oauth';
import { editableServer, freeSlug, listed, nameFrom, reached, visibleServer } from './queries';
import { type Endpoint, knock, listTools, serverNameOf, withClient } from './remote';

export const listServers = () =>
  withOrg(requestOrgId(), async (tx) => ({ data: await listed(tx) }));

export const getServer = (id: string) => withOrg(requestOrgId(), (tx) => visibleServer(tx, id));

const knocked = async (url: string) => {
  const answer = await reached(() => knock(url));

  if (answer.kind === 'none')
    throw fail('MCP_UNREACHABLE', 'No MCP server answers at this address');

  return answer;
};

export const inspect = (endpoint: Endpoint) =>
  reached(() =>
    withClient(endpoint, async (client) => ({
      serverName: serverNameOf(client),
      tools: await listTools(client),
    })),
  );

const BEARER_SCHEME = /(?:^|,\s*)bearer(?:\s|$)/i;

export const probeServer = async (url: string): Promise<McpProbe> => {
  const answer = await knocked(url);

  const base = {
    url,
    serverName: null,
    tools: [],
    oauth: null,
    callbackUrl: await withOrg(requestOrgId(), callbackUrl),
  };

  if (answer.kind === 'open') {
    const found = await inspect({ url, headers: {} });

    return { ...base, ...found, auth: 'none', authMethods: ['none'] };
  }

  const meta = await discoverOAuth(url, answer.wwwAuthenticate);

  if (!meta) {
    const challenge = answer.wwwAuthenticate?.trim() ?? '';

    if (BEARER_SCHEME.test(challenge)) return { ...base, auth: 'bearer', authMethods: ['bearer'] };

    return { ...base, auth: challenge ? 'headers' : 'bearer', authMethods: ['bearer', 'headers'] };
  }

  return {
    ...base,
    auth: 'oauth',
    authMethods: ['oauth'],
    oauth: {
      issuer: meta.issuer,
      dynamicRegistration: Boolean(meta.registrationEndpoint),
      scopes: meta.scopes,
    },
  };
};

const missing = (field: string, message: string) =>
  fail('INVALID_INPUT', message, { issues: [{ path: [field], message }] });

export const sealedOf = (input: Pick<NewMcpServer, 'auth' | 'bearerToken' | 'headers'>) => {
  if (input.auth === 'bearer') {
    if (!input.bearerToken) throw missing('bearerToken', 'Add the token');

    return { bearerToken: input.bearerToken };
  }

  if (input.auth === 'headers') {
    if (!input.headers?.length) throw missing('headers', 'Add at least one header');

    return { headers: input.headers };
  }

  return {};
};

export const oauthMetaFor = async (url: string, clientId: string | undefined) => {
  const answer = await knocked(url);
  const meta = await discoverOAuth(url, answer.kind === 'auth' ? answer.wwwAuthenticate : null);

  if (!meta) throw fail('MCP_REFUSED', 'This server has no OAuth sign-in');

  return { ...meta, clientId: clientId ?? null };
};

interface Saved {
  name: string;
  url: string;
  auth: NewMcpServer['auth'];
  status: 'active' | 'needs_auth';
  ownerId: string | null;
  sealed: Sealed;
  oauthMeta: McpOAuthMeta | null;
  tools: McpTool[];
}

const insertServer = (saved: Saved) =>
  withOrg(requestOrgId(), async (tx) => {
    const id = newId();
    const { sealed, ...fields } = saved;

    await tx.insert(mcpServers).values({
      ...fields,
      id,
      transport: 'streamable_http',
      slug: await freeSlug(tx, saved.name),
      secretId: await saveSealed(tx, sealed, null),
      toolsSyncedAt: saved.status === 'active' ? new Date() : null,
      createdBy: caller('user').userId,
    });

    await recordAudit(tx, {
      action: 'mcp_server.created',
      targetType: 'mcp_server',
      targetId: id,
      targetLabel: saved.name,
      metadata: { url: saved.url, auth: saved.auth, scope: saved.ownerId ? 'personal' : 'org' },
    });

    return visibleServer(tx, id);
  });

export const createServer = async (input: NewMcpServer) => {
  const ownerId = ownerFor(input.scope);

  if (input.auth === 'oauth') {
    return insertServer({
      name: nameFrom(input.name, null, input.url),
      url: input.url,
      auth: 'oauth',
      status: 'needs_auth',
      ownerId,
      sealed: { clientSecret: input.clientSecret },
      oauthMeta: await oauthMetaFor(input.url, input.clientId),
      tools: [],
    });
  }

  const sealed = sealedOf(input);
  const found = await inspect({ url: input.url, headers: authHeaders(input.auth, sealed) });

  return insertServer({
    name: nameFrom(input.name, found.serverName, input.url),
    url: input.url,
    auth: input.auth,
    status: 'active',
    ownerId,
    sealed,
    oauthMeta: null,
    tools: found.tools,
  });
};

export const removeServer = (id: string) =>
  withOrg(requestOrgId(), async (tx) => {
    const { row } = await editableServer(tx, id);

    await tx.delete(mcpServers).where(eq(mcpServers.id, id));
    await tx
      .update(apiKeys)
      .set({ mcpServers: sql`array_remove(${apiKeys.mcpServers}, ${id})` })
      .where(sql`${id} = any(${apiKeys.mcpServers})`);

    await recordAudit(tx, {
      action: 'mcp_server.removed',
      targetType: 'mcp_server',
      targetId: id,
      targetLabel: row.name,
    });

    return { ok: true as const };
  });
