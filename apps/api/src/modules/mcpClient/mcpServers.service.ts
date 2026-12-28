import type { McpProbe, NewMcpServer } from '@erxes/core-contract/mcpServers';
import {
  apiKeys,
  caller,
  type Db,
  type McpOAuthMeta,
  type McpTool,
  mcpServers,
  newId,
  requestOrgId,
  withOrg,
} from '@erxes/core-db';
import { count, eq, isNull, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { fixedWindow } from '~/http/rateLimit';
import { lockKeys } from '~/lib/locks';
import { recordAudit } from '~/modules/audit/audit.service';
import { ownerFor } from './access';
import { POPULAR_APPS } from './apps';
import { authHeaders, type Sealed, saveSealed } from './credentials';
import { callbackUrl, discoverOAuth, serverMcpClient } from './oauth';
import { appsNameAt, oneAppMeta, oneMcpUrl } from './oneConnect';
import { editableServer, freeSlug, listed, nameFrom, reached, visibleServer } from './queries';
import { type SignInTest, signInRefused, testSignIn } from './registeredApp';
import { discoverMcpIcon } from './icon';
import { type Endpoint, knock, readServer, serverNameOf, withClient } from './remote';

export const listServers = () =>
  withOrg(requestOrgId(), async (tx) => ({
    data: await listed(tx),
    appsUrl: oneMcpUrl(),
    popularApps: POPULAR_APPS,
  }));

export const getServer = (id: string) => withOrg(requestOrgId(), (tx) => visibleServer(tx, id));

const knocked = async (url: string) => {
  const answer = await reached(() => knock(url));

  if (answer.kind === 'none')
    throw fail('MCP_UNREACHABLE', 'No MCP server answers at this address');

  return answer;
};

export const inspect = (endpoint: Endpoint) => reached(() => withClient(endpoint, readServer));

const signInMeta = async (url: string, wwwAuthenticate: string | null) =>
  oneAppMeta(url) ?? discoverOAuth(url, wwwAuthenticate);

const BEARER_SCHEME = /(?:^|,\s*)bearer(?:\s|$)/i;

let probeCount: ReturnType<typeof fixedWindow> | undefined;

const countProbe = async () => {
  probeCount ??= fixedWindow({ windowSeconds: 60, max: 30 });

  const retryAfter = await probeCount(`mcp-probe:${requestOrgId()}:${caller('user').userId}`);

  if (retryAfter !== null) {
    throw fail('TOO_MANY_REQUESTS', `Too many checks: try again in ${retryAfter} seconds`);
  }
};

const signInOf = (
  url: string,
  meta: Awaited<ReturnType<typeof discoverOAuth>>,
  wwwAuthenticate: string | null,
  test: SignInTest | null,
): Pick<McpProbe, 'auth' | 'authMethods' | 'oauth'> => {
  if (!meta) {
    const challenge = wwwAuthenticate?.trim() ?? '';

    if (BEARER_SCHEME.test(challenge)) {
      return { auth: 'bearer', authMethods: ['bearer'], oauth: null };
    }

    return {
      auth: challenge ? 'headers' : 'bearer',
      authMethods: ['bearer', 'headers'],
      oauth: null,
    };
  }

  const ready = test === null || test.ready;

  return {
    auth: ready ? 'oauth' : 'bearer',
    authMethods: ['oauth', 'bearer'],
    oauth: {
      issuer: meta.issuer,
      dynamicRegistration: Boolean(meta.registrationEndpoint),
      ready,
      refused: test && !test.ready ? test.refused : null,
      serverApp: serverMcpClient(url, meta) !== null,
      scopes: meta.scopes,
    },
  };
};

export const probeServer = async (url: string): Promise<McpProbe> => {
  await countProbe();

  const answer = await knocked(url);

  const base = {
    url,
    serverName: appsNameAt(url),
    tools: [],
    oauth: null,
    callbackUrl: await withOrg(requestOrgId(), callbackUrl),
  };

  if (answer.kind === 'open') {
    const found = await inspect({ url, headers: {} });

    return {
      ...base,
      serverName: serverNameOf(found.info),
      tools: found.tools,
      iconUrl: await discoverMcpIcon(url, found.info),
      auth: 'none',
      authMethods: ['none'],
    };
  }

  const [meta, iconUrl] = await Promise.all([
    signInMeta(url, answer.wwwAuthenticate),
    discoverMcpIcon(url),
  ]);

  const test = meta && !serverMcpClient(url, meta) ? await testSignIn(meta) : null;

  return { ...base, ...signInOf(url, meta, answer.wwwAuthenticate, test), iconUrl };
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
  const meta = await signInMeta(url, answer.kind === 'auth' ? answer.wwwAuthenticate : null);

  if (!meta) throw fail('MCP_REFUSED', 'This server has no OAuth sign-in');

  if (serverMcpClient(url, meta)) return { ...meta, clientId: null };

  if (clientId) return { ...meta, clientId };

  const test = await testSignIn(meta);

  if (!test.ready) throw signInRefused(test.refused);

  return { ...meta, clientId: null };
};

const ORG_CONNECTORS = 20;

const PERSONAL_CONNECTORS = 10;

const ensureRoom = async (tx: Db, ownerId: string | null) => {
  await lockKeys(tx, [`mcp-servers:${requestOrgId()}:${ownerId ?? 'org'}`]);

  const [held] = await tx
    .select({ total: count() })
    .from(mcpServers)
    .where(ownerId ? eq(mcpServers.ownerId, ownerId) : isNull(mcpServers.ownerId));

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

interface Saved {
  name: string;
  url: string;
  auth: NewMcpServer['auth'];
  status: 'active' | 'needs_auth';
  ownerId: string | null;
  sealed: Sealed;
  oauthMeta: McpOAuthMeta | null;
  tools: McpTool[];
  instructions: string | null;
  iconUrl: string | null;
}

const insertServer = (saved: Saved) =>
  withOrg(requestOrgId(), async (tx) => {
    await ensureRoom(tx, saved.ownerId);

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
    const [oauthMeta, iconUrl] = await Promise.all([
      oauthMetaFor(input.url, input.clientId),
      discoverMcpIcon(input.url),
    ]);

    return insertServer({
      name: nameFrom(input.name, appsNameAt(input.url), input.url),
      url: input.url,
      auth: 'oauth',
      status: 'needs_auth',
      ownerId,
      sealed: serverMcpClient(input.url, oauthMeta) ? {} : { clientSecret: input.clientSecret },
      oauthMeta,
      tools: [],
      instructions: null,
      iconUrl,
    });
  }

  const sealed = sealedOf(input);
  const found = await inspect({ url: input.url, headers: authHeaders(input.auth, sealed) });

  return insertServer({
    name: nameFrom(input.name, serverNameOf(found.info), input.url),
    url: input.url,
    auth: input.auth,
    status: 'active',
    ownerId,
    sealed,
    oauthMeta: null,
    tools: found.tools,
    instructions: found.instructions,
    iconUrl: await discoverMcpIcon(input.url, found.info),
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
