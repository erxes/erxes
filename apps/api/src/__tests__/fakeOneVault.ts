import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { z } from 'zod';
import {
  actionsOf,
  definitionOf,
  type FakeApp,
  GARBLED_KEY,
  listedRow,
  offeredRow,
  REFUSED_KEY,
  VAULT_APPS,
} from './fakeVaultApps';

export const VAULT_KEY = 'one-account-key-0001';

const Identity = z.strictObject({
  identity: z.string().min(1),
  identityType: z.literal(['user', 'organization']),
});

const Values = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]));

const Authorize = z.strictObject({
  secretId: z.string(),
  formData: Values,
  connOauthDefId: z.string(),
  requestId: z.string(),
  name: z.string(),
});

const Create = z.strictObject({
  authForm: Values,
  connectionDefinitionId: z.string(),
  requestId: z.string(),
  name: z.string(),
});

interface Connection {
  id: string;
  key: string;
  platform: string;
  name: string;
  identity: string;
  form: z.infer<typeof Values>;
}

interface SignIn {
  status: 'pending' | 'success' | 'failure';
  error: string | null;
  connection: Connection | null;
  pending: Omit<Connection, 'id' | 'key'>;
}

interface Call {
  method: string | undefined;
  path: string;
  headers: IncomingMessage['headers'];
  body: string;
}

const readBody = async (req: IncomingMessage) => {
  let raw = '';

  for await (const chunk of req) raw += String(chunk);

  return raw;
};

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

/** An error as the app service words it. */
const refuse = (res: ServerResponse, status: number, message: string) =>
  send(res, status, { correlationId: 'c-1', key: 'err::1', message, type: 'refused', status });

const html = (res: ServerResponse, title: string, body: string) => {
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(`<!doctype html><html lang="en"><title>${title}</title><h1>${title}</h1>${body}</html>`);
};

/** Six rows at most, so a list has pages to read. */
const page = <T>(url: URL, rows: T[]) => {
  const limit = Math.min(Number(url.searchParams.get('limit')), 6);
  const at = (Number(url.searchParams.get('page')) - 1) * limit;

  return { rows: rows.slice(at, at + limit), pages: Math.ceil(rows.length / limit) };
};

const appBy = (match: (app: FakeApp) => boolean) => VAULT_APPS.find(match);

/**
 * One's AuthKit, vault and passthrough, as its live API answers: a `requestId` opens one connection
 * and never a second, and only calls with the account key list, search, delete or pass through.
 */
export const fakeOneVault = async (port = 0) => {
  const requests = new Map<string, string>();
  const signIns = new Map<string, SignIn>();
  const connections = new Map<string, Connection>();
  const seen = { identities: [] as string[], calls: [] as Call[], deleted: [] as string[] };
  let made = 0;
  let isDown = false;
  let deleteStatus = 200;
  let meanwhile: (() => Promise<unknown>) | null = null;

  const next = (prefix: string) => {
    made += 1;

    return `${prefix}-${made}`;
  };

  const connect = (pending: SignIn['pending']) => {
    const id = next('conn');
    const connection = { ...pending, id, key: `live::${pending.platform}::${id}` };

    connections.set(id, connection);

    return connection;
  };

  /** Spends a request id; its identity, or null once it was used. */
  const spend = (requestId: string) => {
    const identity = requests.get(requestId) ?? null;

    requests.delete(requestId);

    return identity;
  };

  const held = (key: unknown) => [...connections.values()].find((row) => row.key === key);

  const finish = (state: string, isAllowed: boolean) => {
    const signIn = signIns.get(state);

    if (signIn?.status !== 'pending') throw new Error(`No sign-in waits for ${state}`);

    signIns.set(
      state,
      isAllowed
        ? { ...signIn, status: 'success', connection: connect(signIn.pending) }
        : { ...signIn, status: 'failure', error: 'One: access_denied by the provider' },
    );
  };

  const dashboard = (url: URL, body: string, res: ServerResponse) => {
    const { identity, identityType } = Identity.parse(JSON.parse(body));
    const requestId = next('request');

    requests.set(requestId, identity);

    if (url.searchParams.get('limit') === '1') seen.identities.push(`${identityType}:${identity}`);

    return send(res, 200, {
      ...page(url, VAULT_APPS.filter(({ unoffered }) => !unoffered).map(offeredRow)),
      requestId,
    });
  };

  const authorize = (base: string, body: string, res: ServerResponse) => {
    const { secretId, formData, connOauthDefId, requestId, name } = Authorize.parse(
      JSON.parse(body),
    );

    const app = appBy(({ platform }) => `secret::${platform}` === secretId);
    const identity = spend(requestId);

    if (!identity) return refuse(res, 400, 'OAuth request is not in pending state');

    if (!app || connOauthDefId !== `oauth_def::${app.platform}`)
      return refuse(res, 400, 'Unknown app');

    const pending = { platform: app.platform, name, identity, form: formData };

    if (app.clientCredentials) return send(res, 200, connect(pending));

    const state = next('state');

    signIns.set(state, { status: 'pending', error: null, connection: null, pending });

    return send(res, 200, { url: `${base}/consent?state=${state}`, state });
  };

  const create = (body: string, res: ServerResponse) => {
    const { authForm, connectionDefinitionId, requestId, name } = Create.parse(JSON.parse(body));
    const app = appBy(({ platform }) => `conn_def::${platform}` === connectionDefinitionId);
    const identity = spend(requestId);

    if (!identity) return refuse(res, 400, 'Request is not in pending state');

    if (!app || Object.values(authForm).includes(REFUSED_KEY))
      return refuse(res, 400, `One: Invalid API key ${REFUSED_KEY}`);

    const connection = connect({ platform: app.platform, name, identity, form: authForm });
    const isGarbled = Object.values(authForm).includes(GARBLED_KEY);

    return send(res, 200, isGarbled ? { ...connection, id: undefined } : connection);
  };

  const passThrough = (req: IncomingMessage, url: URL, body: string, res: ServerResponse) => {
    const path = `${url.pathname.replace('/v1/passthrough', '')}${url.search}`;

    seen.calls.push({ method: req.method, path, headers: req.headers, body });

    if (!held(req.headers['x-one-connection-key'])) return refuse(res, 404, 'Connection not found');

    if (path.startsWith('/missing')) return send(res, 404, { error: 'No such message' });

    if (path.startsWith('/elsewhere')) {
      res.writeHead(302, { location: `http://${req.headers.host}/v1/passthrough/followed` });
      res.end();

      return undefined;
    }

    return send(res, 200, { id: 'msg_1', method: req.method, path });
  };

  /** The provider's own page, where the member allows erxes in. */
  const consent = (url: URL, res: ServerResponse) => {
    const state = url.searchParams.get('state') ?? '';
    const answer = url.searchParams.get('answer');
    const name = appBy(({ platform }) => platform === signIns.get(state)?.pending.platform)?.title;

    if (answer) {
      finish(state, answer === 'allow');

      return html(res, 'Done', '<p>You can close this window.</p>');
    }

    const link = (to: string, text: string) =>
      `<p><a href="/consent?state=${state}&answer=${to}">${text}</a></p>`;

    return html(res, `Sign in to ${name}`, link('allow', 'Allow') + link('deny', 'Deny'));
  };

  /** The calls that need the account key. */
  const keyed = async (req: IncomingMessage, url: URL, res: ServerResponse) => {
    if (req.headers['x-one-secret'] !== VAULT_KEY) return refuse(res, 401, 'Invalid API key');

    const body = await readBody(req);
    const { pathname, searchParams } = url;

    if (pathname === '/v1/authkit/dashboard') return dashboard(url, body, res);

    if (pathname.startsWith('/v1/passthrough')) return passThrough(req, url, body, res);

    if (pathname === '/v1/vault/connections') {
      const during = meanwhile;

      meanwhile = null;
      await during?.();

      const key = searchParams.get('key');
      const rows = [...connections.values()].filter((row) => !key || row.key === key);

      return send(res, 200, { rows, pages: 1 });
    }

    if (req.method === 'DELETE') {
      const id = decodeURIComponent(pathname.split('/').at(-1) ?? '');

      seen.deleted.push(id);

      if (deleteStatus === 200) connections.delete(id);

      return deleteStatus === 200 ? send(res, 200, {}) : refuse(res, deleteStatus, 'Not deleted');
    }

    const platform = decodeURIComponent(pathname.split('/').at(-1) ?? '');
    const limit = Number(searchParams.get('limit'));

    return send(res, 200, actionsOf(platform, searchParams.get('query') ?? '', limit));
  };

  const open = async (req: IncomingMessage, url: URL, res: ServerResponse) => {
    const { pathname, searchParams } = url;
    const last = decodeURIComponent(pathname.split('/').at(-1) ?? '');

    if (pathname === '/consent') return consent(url, res);

    if (pathname === '/v1/available-connectors') {
      return send(res, 200, page(url, VAULT_APPS.map(listedRow)));
    }

    if (pathname.startsWith('/v1/connection-definitions/')) {
      const app = appBy(({ platform }) => `conn_def::${platform}` === last);

      return app ? send(res, 200, definitionOf(app)) : refuse(res, 404, 'Not found');
    }

    if (pathname.startsWith('/v1/connection-oauth-definitions/view/')) {
      return send(res, 200, {
        id: `oauth_def::${last}`,
        connectionDefId: `conn_def::${last}`,
        connectionPlatform: last,
        flowType: 'authorization_code',
      });
    }

    if (pathname === '/v1/connections/oauth/authorize') {
      return authorize(base, await readBody(req), res);
    }

    if (pathname === '/v1/connections/oauth/check') {
      const signIn = signIns.get(searchParams.get('state') ?? '');

      return signIn
        ? send(res, 200, { ...signIn, pending: undefined })
        : refuse(res, 404, 'Unknown state');
    }

    if (pathname === '/v1/connections') return create(await readBody(req), res);

    return refuse(res, 404, 'Not found');
  };

  const KEYED = /^\/v1\/(?:authkit|vault|passthrough|available-actions)(?:\/|$)/;

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');

    if (isDown) return refuse(res, 503, 'One is down');

    const answer = KEYED.test(url.pathname) ? keyed(req, url, res) : open(req, url, res);

    return void answer.catch((error: unknown) => refuse(res, 422, String(error)));
  }).listen(port);

  await once(server, 'listening');

  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('not listening on a port');

  const base = `http://127.0.0.1:${address.port}`;

  return {
    url: base,
    seen,
    /** The connections it holds now. */
    connections: () => [...connections.values()],
    /** The member's answer on the page `url` opens. */
    answer: (url: string, isAllowed: boolean) =>
      finish(new URL(url).searchParams.get('state') ?? '', isAllowed),
    /** Removes a connection at the service, as its own dashboard can. */
    drop: (id: string) => connections.delete(id),
    /** Does `run` while the next question about its connections waits for the answer. */
    duringNextCheck: (run: () => Promise<unknown>) => {
      meanwhile = run;
    },
    setDown: (on: boolean) => {
      isDown = on;
    },
    setDeleteStatus: (status: number) => {
      deleteStatus = status;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
};

export type FakeOneVault = Awaited<ReturnType<typeof fakeOneVault>>;
