import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { UnsecuredJWT } from 'jose';
import { z } from 'zod';
import { SESSION_COOKIE } from '~/http/cookies';
import { sha256 } from '~/lib/crypto';
import type { CoreClient } from './support';

export const BEARER = 'mcp-static-token-1';

export const API_KEY = 'mcp-header-key-1';

const TOOLS = [
  {
    name: 'get_weather',
    title: 'Get weather',
    description: 'The weather in a city',
    inputSchema: {
      type: 'object',
      properties: { city: { type: 'string' } },
      required: ['city'],
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'add_note',
    description: 'Saves a note',
    inputSchema: { type: 'object', properties: { text: { type: 'string' } } },
  },
];

const Rpc = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});

const Call = z.object({
  name: z.string(),
  arguments: z.record(z.string(), z.unknown()).optional(),
});

interface Grant {
  challenge: string;
  clientId: string;
  redirectUri: string;
}

const readBody = async (req: IncomingMessage) => {
  let raw = '';

  for await (const chunk of req) raw += String(chunk);

  return raw;
};

const json = (res: ServerResponse, status: number, body: unknown, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
};

interface Seen {
  calls: { tool: string; args: unknown; auth: string | undefined }[];
  registered: number;
  refreshed: number;
  exchanged: number;
  clients: { id: string | null; secret: string | null }[];
}

export const fakeMcp = async () => {
  const seen: Seen = { calls: [], registered: 0, refreshed: 0, exchanged: 0, clients: [] };

  const grants = new Map<string, Grant>();
  let onTools: (() => Promise<unknown>) | undefined;
  const access = new Map<string, number>();
  const refresh = new Set<string>();
  const spentRefresh = new Set<string>();
  let refreshDelayMs = 0;
  let refreshError: string | null = null;
  let instructions: string | undefined;
  let issued = 0;
  let lifetime = 3600;
  let refreshLifetime: number | null = null;
  let base = '';
  let approvedOnly = false;

  const issue = (res: ServerResponse) => {
    issued += 1;
    access.set(`at-${issued}`, Date.now() + lifetime * 1000);

    const refreshToken =
      refreshLifetime === null
        ? `rt-${issued}`
        : new UnsecuredJWT({})
            .setJti(`rt-${issued}`)
            .setExpirationTime(Math.floor(Date.now() / 1000) + refreshLifetime)
            .encode();

    refresh.add(refreshToken);
    json(res, 200, {
      access_token: `at-${issued}`,
      refresh_token: refreshToken,
      token_type: 'Bearer',
      expires_in: lifetime,
    });
  };

  const token = async (req: IncomingMessage, res: ServerResponse) => {
    const form = new URLSearchParams(await readBody(req));
    const code = form.get('code') ?? '';
    const grant = grants.get(code);

    seen.clients.push({ id: form.get('client_id'), secret: form.get('client_secret') });

    if (form.get('grant_type') === 'refresh_token') {
      if (refreshError) return json(res, 503, { error: refreshError });

      if (refreshDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, refreshDelayMs));

      const given = form.get('refresh_token') ?? '';

      if (!refresh.delete(given)) {
        if (spentRefresh.has(given)) {
          access.clear();
          refresh.clear();
        }

        return json(res, 400, { error: 'invalid_grant' });
      }

      spentRefresh.add(given);
      seen.refreshed += 1;

      return issue(res);
    }

    const verified =
      grant && sha256(form.get('code_verifier') ?? '', 'base64url') === grant.challenge;

    if (!verified || form.get('redirect_uri') !== grant.redirectUri) {
      return json(res, 400, { error: 'invalid_grant' });
    }

    grants.delete(code);
    seen.exchanged += 1;

    return issue(res);
  };

  const authorize = (url: URL, res: ServerResponse) => {
    const code = `code-${grants.size + 1}-${Date.now()}`;
    const redirectUri = url.searchParams.get('redirect_uri') ?? '';

    grants.set(code, {
      challenge: url.searchParams.get('code_challenge') ?? '',
      clientId: url.searchParams.get('client_id') ?? '',
      redirectUri,
    });

    const back = new URL(redirectUri);

    back.searchParams.set('code', code);
    back.searchParams.set('state', url.searchParams.get('state') ?? '');
    res.writeHead(302, { location: back.toString() });
    res.end();
  };

  const rpc = async (req: IncomingMessage, res: ServerResponse) => {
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
        serverInfo: { name: 'fake-weather', title: 'Weather', version: '1.0.0' },
        ...(instructions ? { instructions } : {}),
      });
    }

    if (message.method === 'tools/list') {
      const listing = onTools;

      onTools = undefined;
      await listing?.();

      return reply({ tools: TOOLS });
    }

    const call = Call.parse(message.params);

    seen.calls.push({ tool: call.name, args: call.arguments, auth: req.headers.authorization });

    return reply({ content: [{ type: 'text', text: `Sunny in ${String(call.arguments?.city)}` }] });
  };

  const allowed = (req: IncomingMessage, path: string) => {
    const auth = req.headers.authorization ?? '';

    if (path === '/bearer/mcp') return auth === `Bearer ${BEARER}`;

    if (path === '/header/mcp') return req.headers['x-api-key'] === API_KEY;

    if (path === '/oauth/mcp') return (access.get(auth.slice(7)) ?? 0) > Date.now();

    return true;
  };

  const metadata = {
    '/.well-known/oauth-protected-resource/oauth/mcp': () => ({
      resource: `${base}/oauth/mcp`,
      authorization_servers: [`${base}/as`],
      scopes_supported: ['notes'],
    }),
    '/.well-known/oauth-authorization-server/as': () => ({
      issuer: `${base}/as`,
      authorization_endpoint: `${base}/as/authorize`,
      token_endpoint: `${base}/as/token`,
      registration_endpoint: `${base}/as/register`,
      response_types_supported: ['code'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['client_secret_post'],
    }),
  };

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;
    const known = Object.entries(metadata).find(([at]) => at === path);

    if (known) return json(res, 200, known[1]());

    if (path === '/as/authorize') return authorize(url, res);

    if (path === '/as/token') return void token(req, res);

    if (path === '/as/register') {
      if (approvedOnly) {
        return json(res, 400, {
          error: 'invalid_redirect_uri',
          error_description:
            'The provided redirect URIs are not approved for use by this authorization server.',
        });
      }

      seen.registered += 1;

      return json(res, 201, { client_id: 'dcr-client', client_secret: 'dcr-secret' });
    }

    if (!path.endsWith('/mcp') || req.method !== 'POST') return json(res, 405, {});

    if (!allowed(req, path)) {
      if (path === '/header/mcp') return json(res, 401, { error: 'unauthorized' });

      const challenge =
        path === '/oauth/mcp'
          ? `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/oauth/mcp"`
          : 'Bearer';

      return json(res, 401, { error: 'unauthorized' }, { 'www-authenticate': challenge });
    }

    return void rpc(req, res);
  }).listen(0, '127.0.0.1');

  await once(server, 'listening');

  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('not listening on a port');

  base = `http://127.0.0.1:${address.port}`;

  return {
    url: (path: string) => `${base}${path}`,
    seen,
    expireTokens: () => access.forEach((_, key) => access.set(key, 0)),
    revokeRefresh: () => refresh.clear(),
    setLifetime: (seconds: number) => {
      lifetime = seconds;
    },
    /** Refresh tokens that say when they end, `seconds` from their issue; null for opaque ones. */
    setRefreshLifetime: (seconds: number | null) => {
      refreshLifetime = seconds;
    },
    approvedAppsOnly: (on: boolean) => {
      approvedOnly = on;
    },
    setInstructions: (value: string | undefined) => {
      instructions = value;
    },
    setRefreshDelay: (ms: number) => {
      refreshDelayMs = ms;
    },
    failRefreshWith: (error: string | null) => {
      refreshError = error;
    },
    whileListingTools: (run: () => Promise<unknown>) => {
      onTools = run;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
};

export type FakeMcp = Awaited<ReturnType<typeof fakeMcp>>;

interface SignInServer {
  url: (path: string) => string;
  token: (user?: string) => Promise<string>;
}

export const signInMcp = async (
  server: SignInServer,
  api: CoreClient,
  id: string,
  user?: string,
  returnTo?: string,
) => {
  const { url } = await api.assistant.authorizeMcpServer({ id, returnTo });
  const consent = await fetch(url, { redirect: 'manual' });
  const back = new URL(consent.headers.get('location') ?? '');

  return fetch(server.url(`/core/v1/mcp-servers/oauth/callback${back.search}`), {
    redirect: 'manual',
    headers: { cookie: `${SESSION_COOKIE}=${await server.token(user)}` },
  });
};
