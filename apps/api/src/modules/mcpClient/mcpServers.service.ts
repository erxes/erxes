import type { McpAuthKind, McpProbe, NewMcpServer } from '@erxes/core-contract/mcpServers';
import { apiKeys, caller, mcpServers, requestOrgId, withOrg } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { fixedWindow } from '~/http/rateLimit';
import { recordAudit } from '~/modules/audit/audit.service';
import { ownerFor } from './access';
import { authHeaders, vaultOf } from './credentials';
import { insertServer } from './newServer';
import { callbackUrl, discoverOAuth, serverMcpClient } from './oauth';
import { editableServer, listed, nameFrom, reached, visibleServer } from './queries';
import { type SignInTest, signInRefused, testSignIn } from './registeredApp';
import { discoverMcpIcon } from './icon';
import { type Endpoint, knock, readServer, serverNameOf, withClient } from './remote';
import { forgetConnection, vaultOn } from './vaultApi';
import { popularApps } from './vaultCatalog';

export const listServers = () =>
  withOrg(requestOrgId(), async (tx) => ({
    data: await listed(tx),
    appsEnabled: vaultOn(),
    popularApps: popularApps(),
  }));

export const getServer = (id: string) => withOrg(requestOrgId(), (tx) => visibleServer(tx, id));

const knocked = async (url: string) => {
  const answer = await reached(() => knock(url));

  if (answer.kind === 'none')
    throw fail('MCP_UNREACHABLE', 'No MCP server answers at this address');

  return answer;
};

export const inspect = (endpoint: Endpoint) => reached(() => withClient(endpoint, readServer));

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
      serverApp: serverMcpClient(meta) !== null,
      scopes: meta.scopes,
    },
  };
};

export const probeServer = async (url: string): Promise<McpProbe> => {
  await countProbe();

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
    discoverOAuth(url, answer.wwwAuthenticate),
    discoverMcpIcon(url),
  ]);

  const test = meta && !serverMcpClient(meta) ? await testSignIn(meta) : null;

  return { ...base, ...signInOf(meta, answer.wwwAuthenticate, test), iconUrl };
};

export const invalid = (field: string, message: string) =>
  fail('INVALID_INPUT', message, { issues: [{ path: [field], message }] });

export const sealedOf = (
  input: Pick<NewMcpServer, 'bearerToken' | 'headers'> & { auth: McpAuthKind },
) => {
  if (input.auth === 'bearer') {
    if (!input.bearerToken) throw invalid('bearerToken', 'Add the token');

    return { bearerToken: input.bearerToken };
  }

  if (input.auth === 'headers') {
    if (!input.headers?.length) throw invalid('headers', 'Add at least one header');

    return { headers: input.headers };
  }

  return {};
};

export const oauthMetaFor = async (url: string, clientId: string | undefined) => {
  const answer = await knocked(url);
  const meta = await discoverOAuth(url, answer.kind === 'auth' ? answer.wwwAuthenticate : null);

  if (!meta) throw fail('MCP_REFUSED', 'This server has no OAuth sign-in');

  if (serverMcpClient(meta)) return { ...meta, clientId: null };

  if (clientId) return { ...meta, clientId };

  const test = await testSignIn(meta);

  if (!test.ready) throw signInRefused(test.refused);

  return { ...meta, clientId: null };
};

export const createServer = async (input: NewMcpServer) => {
  const { url, auth } = input;
  const base = { url, auth, transport: 'streamable_http' as const, ownerId: ownerFor(input.scope) };

  if (auth === 'oauth') {
    const [oauthMeta, iconUrl] = await Promise.all([
      oauthMetaFor(url, input.clientId),
      discoverMcpIcon(url),
    ]);

    return withOrg(requestOrgId(), (tx) =>
      insertServer(tx, {
        ...base,
        name: nameFrom(input.name, null, url),
        status: 'needs_auth',
        sealed: serverMcpClient(oauthMeta) ? {} : { clientSecret: input.clientSecret },
        oauthMeta,
        iconUrl,
      }),
    );
  }

  const sealed = sealedOf(input);
  const { info, tools, instructions } = await inspect({ url, headers: authHeaders(auth, sealed) });
  const iconUrl = await discoverMcpIcon(url, info);

  return withOrg(requestOrgId(), (tx) =>
    insertServer(tx, {
      ...base,
      name: nameFrom(input.name, serverNameOf(info), url),
      sealed,
      tools,
      instructions,
      iconUrl,
    }),
  );
};

export const removeServer = async (id: string) => {
  const { row, sealed } = await withOrg(requestOrgId(), async (tx) => {
    const removed = await editableServer(tx, id);

    await tx.delete(mcpServers).where(eq(mcpServers.id, id));
    await tx
      .update(apiKeys)
      .set({ mcpServers: sql`array_remove(${apiKeys.mcpServers}, ${id})` })
      .where(sql`${id} = any(${apiKeys.mcpServers})`);

    await recordAudit(tx, {
      action: 'mcp_server.removed',
      targetType: 'mcp_server',
      targetId: id,
      targetLabel: removed.row.name,
    });

    return removed;
  });

  if (row.transport === 'vault') await forgetConnection(vaultOf(sealed));

  return { ok: true as const };
};
