import { withOrg } from '@erxes/core-db';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { SESSION_COOKIE } from '~/http/cookies';
import { inOrder } from '~/lib/sequence';
import { loadServer } from '~/modules/mcpClient/connection';
import { useTestDatabase } from './db';
import { type FakeMcp, fakeMcp, signInMcp } from './fakeMcp';
import { useTwoOrgs } from './support';

const SHARED_CALLBACK = 'https://xos-staging.xos.erxes.io/core/v1/integrations/oauth/callback';

const SERVER_SECRET = 'erxes-platform-mcp-secret';

describe('MCP connectors on shared SaaS', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let mcp: FakeMcp;

  beforeAll(async () => {
    mcp = await fakeMcp();
  });

  afterAll(() => mcp.close());

  const add = (scope: 'org' | 'personal', name: string) =>
    t.other().assistant.addMcpServer({ url: mcp.url('/open/mcp'), name, scope, auth: 'none' });

  const codeOf = (url: string) =>
    t
      .other()
      .assistant.probeMcpServer({ url })
      .then(
        () => 'answered',
        (error: unknown) => (error instanceof Error && 'code' in error ? String(error.code) : ''),
      );

  it('signs in through the shared callback host and finishes on the organisation’s address', async () => {
    config.integrations.oauthCallbackUrl = SHARED_CALLBACK;

    try {
      const probe = await t.owner().assistant.probeMcpServer({ url: mcp.url('/oauth/mcp') });

      expect(probe.callbackUrl).toBe(
        'https://xos-staging.xos.erxes.io/core/v1/mcp-servers/oauth/callback',
      );

      const server = await t.owner().assistant.addMcpServer({
        url: mcp.url('/oauth/mcp'),
        scope: 'org',
        auth: 'oauth',
      });

      const { url } = await t.owner().assistant.authorizeMcpServer({ id: server.id });

      expect(new URL(url).searchParams.get('redirect_uri')).toBe(probe.callbackUrl);

      const consent = await fetch(url, { redirect: 'manual' });
      const back = new URL(consent.headers.get('location') ?? '');

      expect(`${back.origin}${back.pathname}`).toBe(probe.callbackUrl);

      const hop = await fetch(t.url(`/core/v1/mcp-servers/oauth/callback${back.search}`), {
        redirect: 'manual',
      });

      const finish = new URL(hop.headers.get('location') ?? '');

      expect(hop.status).toBe(302);
      expect(finish.pathname).toBe('/core/v1/mcp-servers/oauth/finish');

      const done = await fetch(t.url(`${finish.pathname}${finish.search}`), {
        redirect: 'manual',
        headers: { cookie: `${SESSION_COOKIE}=${await t.token()}` },
      });

      expect(done.headers.get('location')).toContain(`connected=${server.id}`);
      expect(await t.owner().assistant.mcpServer({ id: server.id })).toMatchObject({
        status: 'active',
      });
    } finally {
      config.integrations.oauthCallbackUrl = undefined;
    }
  });

  it('tells a bare visit to the shared callback where to start', async () => {
    config.integrations.oauthCallbackUrl = SHARED_CALLBACK;

    try {
      const bare = await fetch(t.url('/core/v1/mcp-servers/oauth/callback'), {
        redirect: 'manual',
      });

      expect(bare.status).toBe(400);
      expect(await bare.text()).toBe('Start sign-in from Settings › Connectors.');
    } finally {
      config.integrations.oauthCallbackUrl = undefined;
    }
  });

  it('signs every organisation in with the OAuth app erxes holds, never showing its secret', async () => {
    config.integrations.mcpOAuthApps = {
      [mcp.url('')]: { clientId: 'erxes-app', clientSecret: SERVER_SECRET },
    };

    try {
      const probe = await t.owner().assistant.probeMcpServer({ url: mcp.url('/oauth/mcp') });

      expect(probe.oauth).toMatchObject({ serverApp: true });

      const server = await t.owner().assistant.addMcpServer({
        url: mcp.url('/oauth/mcp'),
        auth: 'oauth',
        clientId: 'tenant-client',
        clientSecret: 'tenant-secret',
      });

      expect(server).toMatchObject({ serverApp: true, clientId: null, dynamicClient: false });

      const registered = mcp.seen.registered;
      const back = await signInMcp(t, t.owner(), server.id);

      expect(back.headers.get('location')).toContain(`connected=${server.id}`);
      expect(mcp.seen.registered).toBe(registered);
      expect(mcp.seen.clients.at(-1)).toEqual({ id: 'erxes-app', secret: SERVER_SECRET });

      const listed = await t.owner().assistant.mcpServers({});

      expect(JSON.stringify(listed)).not.toContain(SERVER_SECRET);
      expect(listed.data.find((row) => row.id === server.id)).toMatchObject({
        status: 'active',
        serverApp: true,
      });

      const { sealed } = await withOrg(t.ids.org, (tx) => loadServer(tx, server.id));

      expect(sealed.clientSecret).toBeUndefined();
      expect(JSON.stringify(sealed)).not.toContain(SERVER_SECRET);
    } finally {
      config.integrations.mcpOAuthApps = {};
    }
  });

  it('caps the organisation at 20 connectors and each member at 10 of their own', async () => {
    for (const index of Array.from({ length: 20 }, (_, at) => at)) await add('org', `Org ${index}`);

    for (const index of Array.from({ length: 10 }, (_, at) => at))
      await add('personal', `Own ${index}`);

    await expect(add('org', 'One too many')).rejects.toMatchObject({
      status: 400,
      code: 'LIMIT_EXCEEDED',
    });
    await expect(add('personal', 'One too many')).rejects.toMatchObject({
      status: 400,
      code: 'LIMIT_EXCEEDED',
    });
  });

  it('refuses an MCP address on erxes’s own hosts outside development', async () => {
    const app = config.app.url;

    config.app.url = 'https://{subdomain}.xos.erxes.io';
    config.integrations.oauthCallbackUrl = SHARED_CALLBACK;
    config.outbound.allowPrivate = false;

    try {
      await expect(
        t.member().assistant.probeMcpServer({ url: 'https://acme.xos.erxes.io/mcp' }),
      ).rejects.toMatchObject({ code: 'INVALID_URL', message: /erxes itself/ });
      await expect(
        t.member().assistant.probeMcpServer({ url: 'https://xos.erxes.io/core/v1/mcp' }),
      ).rejects.toMatchObject({ code: 'INVALID_URL', message: /erxes itself/ });
    } finally {
      config.outbound.allowPrivate = true;
      config.integrations.oauthCallbackUrl = undefined;
      config.app.url = app;
    }
  });

  it('limits a member to 30 server checks a minute', async () => {
    const answers: string[] = [];

    await inOrder(Array.from({ length: 30 }), async () => {
      answers.push(await codeOf(mcp.url('/missing')));
    });

    expect(new Set(answers)).toEqual(new Set(['MCP_UNREACHABLE']));
    expect(await codeOf(mcp.url('/missing'))).toBe('TOO_MANY_REQUESTS');
  });
});
