import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { UnsecuredJWT } from 'jose';
import { z } from 'zod';
import { sha256 } from '~/lib/crypto';

export const ONE_CLIENT_ID = 'one-test-client-id';

export const ONE_CLIENT_SECRET = 'one_secret_test_0001';

export const ONE_INSTRUCTIONS = 'Use search_tools first, then execute_tool.';

const TOOLS = [
  {
    name: 'search_tools',
    title: 'Search tools',
    description: 'Find connected app actions',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'execute_tool',
    title: 'Execute tool',
    description: 'Run a connected app action',
    inputSchema: { type: 'object', properties: { action: { type: 'string' } } },
  },
];

const LOGOS = 'https://assets.withone.ai/connectors';

const CATALOG = [
  { platform: 'gmail', name: 'Gmail', category: 'Communication', active: true },
  { platform: 'slack', name: 'Slack', category: 'Communication', active: true },
  { platform: 'trello', name: 'Trello', category: 'Projects & Tasks', active: true },
  {
    platform: 'elsewhere',
    name: 'Elsewhere',
    category: 'Commerce',
    active: true,
    image: 'https://logos.example.com/elsewhere.png',
  },
  { platform: 'retired', name: 'Retired', category: 'Commerce', active: false },
  { platform: 'Not A Slug', name: 'Broken' },
  { platform: 'a'.repeat(101), name: 'Oversized' },
].map((app) => ({ image: `${LOGOS}/${app.platform}.svg`, ...app }));

const Rpc = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});

const Call = z.object({
  name: z.string(),
  arguments: z.record(z.string(), z.unknown()).optional(),
});

interface RefreshFailure {
  status: number;
  error: string;
}

interface Grant {
  challenge: string;
  redirectUri: string;
  scope: string;
  space: string;
}

interface AuthSeen {
  clientId: string | null;
  scope: string | null;
  permissionSet: string | null;
  loginHint: string | null;
  redirectUri: string | null;
}

const readBody = async (req: IncomingMessage) => {
  let raw = '';

  for await (const chunk of req) raw += String(chunk);

  return raw;
};

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

export const fakeOneConnect = async () => {
  const seen = {
    authorizations: [] as AuthSeen[],
    exchanged: 0,
    refreshed: 0,
    calls: [] as { tool: string; args: unknown; auth: string | undefined }[],
  };

  const grants = new Map<string, Grant>();
  /** Every token One gave out, with the space it reaches. */
  const tokens = new Map<string, string>();
  const refreshes = new Map<string, string>();
  let picked = 'personal';
  let issued = 0;
  let refreshFailure: RefreshFailure | null = null;
  let listing = true;
  /** The apps signed in to in each space. */
  const apps = new Map<string, string[]>();

  const catalog = (url: URL, res: ServerResponse) => {
    if (!listing) return json(res, 503, { error: 'unavailable' });

    const page = Number(url.searchParams.get('page'));
    const half = Math.ceil(CATALOG.length / 2);

    return json(res, 200, { rows: CATALOG.slice((page - 1) * half, page * half), pages: 2 });
  };

  /** Answers for the space the headers name, as One does; a token never reaches past its own. */
  const reachable = (req: IncomingMessage, res: ServerResponse) => {
    const held = tokens.get((req.headers.authorization ?? '').replace('Bearer ', ''));
    const space = String(req.headers['x-one-organization-id'] ?? 'personal');

    if (!held) return json(res, 401, { error: 'invalid_token' });

    if (!listing) return json(res, 503, { error: 'unavailable' });

    if (held !== space) return json(res, 403, { error: 'wrong_space' });

    const rows = (apps.get(space) ?? []).map((platform) => ({
      key: `${space}::${platform}`,
      platform,
    }));

    return json(res, 200, { rows, pages: 1 });
  };

  const authorize = (url: URL, res: ServerResponse) => {
    const redirectUri = url.searchParams.get('redirect_uri') ?? '';

    seen.authorizations.push({
      clientId: url.searchParams.get('client_id'),
      scope: url.searchParams.get('scope'),
      permissionSet: url.searchParams.get('permission_set'),
      loginHint: url.searchParams.get('login_hint'),
      redirectUri: url.searchParams.get('redirect_uri'),
    });

    if (
      url.searchParams.get('response_type') !== 'code' ||
      url.searchParams.get('code_challenge_method') !== 'S256'
    ) {
      return json(res, 400, { error: 'invalid_request' });
    }

    const code = `one-code-${grants.size + 1}-${Date.now()}`;

    grants.set(code, {
      challenge: url.searchParams.get('code_challenge') ?? '',
      redirectUri,
      scope: url.searchParams.get('scope') ?? '',
      space: picked,
    });

    const back = new URL(redirectUri);

    back.searchParams.set('code', code);
    back.searchParams.set('state', url.searchParams.get('state') ?? '');
    res.writeHead(302, { location: back.toString() });
    res.end();
  };

  const issue = (res: ServerResponse, space: string) => {
    issued += 1;

    const accessToken = new UnsecuredJWT({
      organization_ids: space === 'personal' ? [] : [space],
      project_ids: [],
    })
      .setJti(String(issued))
      .encode();

    tokens.set(accessToken, space);
    refreshes.set(`one-refresh-${issued}`, space);

    return json(res, 200, {
      access_token: accessToken,
      refresh_token: `one-refresh-${issued}`,
      token_type: 'Bearer',
      expires_in: 3600,
    });
  };

  const token = async (req: IncomingMessage, res: ServerResponse) => {
    const expected = `Basic ${Buffer.from(`${ONE_CLIENT_ID}:${ONE_CLIENT_SECRET}`).toString('base64')}`;

    if (req.headers.authorization !== expected) return json(res, 401, { error: 'invalid_client' });

    const form = new URLSearchParams(await readBody(req));
    const refresh = form.get('refresh_token') ?? '';
    const refreshing = refreshes.get(refresh);

    if (refreshing) {
      if (refreshFailure) {
        return json(res, refreshFailure.status, { error: refreshFailure.error });
      }

      refreshes.delete(refresh);
      seen.refreshed += 1;

      return issue(res, refreshing);
    }

    const code = form.get('code') ?? '';
    const grant = grants.get(code);

    const verified =
      grant &&
      form.get('grant_type') === 'authorization_code' &&
      form.get('redirect_uri') === grant.redirectUri &&
      sha256(form.get('code_verifier') ?? '', 'base64url') === grant.challenge;

    if (!verified) return json(res, 400, { error: 'invalid_grant' });

    grants.delete(code);
    seen.exchanged += 1;

    return issue(res, grant.space);
  };

  const rpc = async (req: IncomingMessage, res: ServerResponse) => {
    const space = tokens.get((req.headers.authorization ?? '').replace('Bearer ', ''));

    if (!space) {
      return json(res, 401, { error: 'invalid_token' });
    }

    const message = Rpc.parse(JSON.parse(await readBody(req)));

    if (message.id === undefined) {
      res.writeHead(202);
      res.end();

      return;
    }

    const reply = (result: unknown) => json(res, 200, { jsonrpc: '2.0', id: message.id, result });

    if (message.method === 'initialize') {
      return reply({
        protocolVersion: message.params?.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'one', title: 'One', version: '1.0.0' },
        instructions: ONE_INSTRUCTIONS,
      });
    }

    if (message.method === 'tools/list') return reply({ tools: TOOLS });

    const call = Call.parse(message.params);

    seen.calls.push({ tool: call.name, args: call.arguments, auth: req.headers.authorization });

    return reply({
      content: [{ type: 'text', text: `Matched ${String(call.arguments?.query)} in ${space}` }],
    });
  };

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');

    if (url.pathname === '/oauth/authorize' && req.method === 'GET') return authorize(url, res);

    if (url.pathname === '/oauth/token' && req.method === 'POST') return void token(req, res);

    if (url.pathname === '/mcp' && req.method === 'POST') return void rpc(req, res);

    if (url.pathname === '/v1/available-connectors') return catalog(url, res);

    if (url.pathname === '/v1/connections/reachable') return reachable(req, res);

    return json(res, 404, { error: 'not_found' });
  }).listen(0, '127.0.0.1');

  await once(server, 'listening');

  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('not listening on a port');

  const base = `http://127.0.0.1:${address.port}`;

  return {
    url: (path: string) => `${base}${path}`,
    /** The space the member picks on One's page from now on. */
    pickSpace: (space: string) => {
      picked = space;
    },
    /** The apps signed in to in one space from now on. */
    holdApps: (space: string, slugs: string[]) => apps.set(space, slugs),
    /** Whether One's API answers with its lists of apps. */
    listApps: (on: boolean) => {
      listing = on;
    },
    seen,
    expireTokens: () => tokens.clear(),
    failRefresh: (failure: RefreshFailure | null) => {
      refreshFailure = failure;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
};

export type FakeOneConnect = Awaited<ReturnType<typeof fakeOneConnect>>;
