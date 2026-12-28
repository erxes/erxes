import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { SESSION_COOKIE } from '~/http/cookies';
import { chat, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { fakeMcp, signInMcp } from './fakeMcp';
import { connectProvider, fakeModel, lastToolResult, type Script, systemOf } from './fakeModel';
import {
  type FakeOneConnect,
  fakeOneConnect,
  ONE_CLIENT_ID,
  ONE_CLIENT_SECRET,
  ONE_INSTRUCTIONS,
} from './fakeOneConnect';
import { useTwoOrgs } from './support';

const MODEL_KEY = 'fake-kimi-key-for-one-connect-01';

const SHARED_CALLBACK = 'https://xos-staging.xos.erxes.io/core/v1/integrations/oauth/callback';

const callTool =
  (query: string, slug: string): Script =>
  (request) =>
    lastToolResult(request) === null
      ? { tool: 'callApi', input: { procedure: `mcp:${slug}:search_tools`, input: { query } } }
      : { text: 'Done.' };

describe('One Connect MCP connectors', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let one: FakeOneConnect;
  let model: Awaited<ReturnType<typeof fakeModel>>;

  const ask = (query: string, slug = 'apps') => {
    model.script(callTool(query, slug));

    return chat(t.owner(), { message: userMessage(`Find ${query}`), model: 'kimi-k3' });
  };

  /** Asks the admin's own connector, then the organisation's: each must act in its own space. */
  const askBoth = async (query: string) => {
    await ask(query, 'apps');
    expect(model.lastToolResult()).toContain(`Matched ${query} in personal`);
    await ask(query, 'apps_2');
    expect(model.lastToolResult()).toContain(`Matched ${query} in acme`);
  };

  beforeAll(async () => {
    one = await fakeOneConnect();
    model = await fakeModel(MODEL_KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), MODEL_KEY);
  });

  const hosted = config.integrations.one;

  const useApp = (on: boolean) => {
    const app = { clientId: ONE_CLIENT_ID, clientSecret: ONE_CLIENT_SECRET };
    const base = one.url('');

    config.integrations.one = on
      ? {
          apiUrl: base,
          mcpUrl: base,
          app: { ...app, permissionSet: 'perm_sales' },
        }
      : hosted;
  };

  beforeEach(() => {
    one.pickSpace('personal');
    useApp(true);
  });

  afterEach(async () => {
    one.failRefresh(null);
    one.listApps(true);
    useApp(false);
    config.integrations.oauthCallbackUrl = undefined;

    const { data } = await t.owner().assistant.mcpServers({});

    await Promise.all(data.map(({ id }) => t.owner().assistant.removeMcpServer({ id })));
  });

  afterAll(async () => {
    await model.close();
    await one.close();
  });

  const connect = async (scope: 'org' | 'personal') => {
    const server = await t
      .owner()
      .assistant.addMcpServer({ url: one.url('/mcp'), scope, auth: 'oauth' });

    const back = await signInMcp(t, t.owner(), server.id);

    expect(back.headers.get('location')).toContain(`connected=${server.id}`);

    return server.id;
  };

  const statusOf = async (id: string) => (await t.owner().assistant.mcpServer({ id })).status;

  const appsOf = async (id: string) =>
    (await t.owner().assistant.mcpServer({ id })).apps.map(({ name }) => name);

  it('offers apps by name with their logos, and every app One can connect', async () => {
    const { appsUrl, popularApps } = await t.member().assistant.mcpServers({});

    expect(appsUrl).toBe(one.url('/mcp'));
    expect(popularApps.slice(0, 3).map(({ name }) => name)).toEqual([
      'Gmail',
      'Google Calendar',
      'Slack',
    ]);

    const { data } = await t.member().assistant.mcpApps({});

    expect(data.map(({ slug }) => slug)).toEqual(['gmail', 'slack', 'trello', 'elsewhere']);
    expect(data.map(({ iconUrl }) => iconUrl)).toEqual(
      data.map(({ slug }) => `https://assets.withone.ai/connectors/${slug}.svg`),
    );
  });

  it('opens the sign-in on the app the member picked, in their theme', async () => {
    const { id } = await t.owner().assistant.addMcpServer({ url: one.url('/mcp'), auth: 'oauth' });

    const { url } = await t
      .owner()
      .assistant.authorizeMcpServer({ id, openApp: 'gmail', theme: 'dark' });

    expect(new URL(url).hash).toBe('#one_open_app=gmail&one_theme=dark');
    expect(new URL((await t.owner().assistant.authorizeMcpServer({ id })).url).hash).toBe('');
  });

  it('shows the apps signed in to by name, each side its own, here and to the assistant', async () => {
    one.pickSpace('acme');
    one.holdApps('acme', ['slack', 'trello']);
    one.holdApps('personal', ['gmail']);

    const shared = await connect('org');

    one.pickSpace('personal');

    const own = await connect('personal');

    expect(await appsOf(shared)).toEqual(['Slack', 'Trello']);
    expect(await appsOf(own)).toEqual(['Gmail']);

    await ask('invoices');

    const prompt = systemOf(model.chats().at(-1) ?? { model: '', messages: [] });

    expect(prompt).toContain("Slack, Trello (apps, the organisation's, 2 tools)");
    expect(prompt).toContain("Gmail (apps_2, the member's own, 2 tools)");

    one.holdApps('personal', ['gmail', 'trello']);
    await t.owner().assistant.syncMcpServer({ id: own });
    await t.owner().assistant.syncMcpServer({ id: shared });
    expect(await appsOf(own)).toEqual(['Gmail', 'Trello']);
    expect(await appsOf(shared)).toEqual(['Slack', 'Trello']);
  });

  it('finds any app for the assistant by name, and says where it is connected', async () => {
    one.holdApps('personal', ['trello']);
    await connect('personal');

    model.script((request) =>
      lastToolResult(request) === null
        ? { tool: 'listConnectable', input: { app: 'trel' } }
        : { text: 'Done.' },
    );
    await chat(t.owner(), { message: userMessage('Connect Trello'), model: 'kimi-k3' });

    expect(JSON.parse(model.lastToolResult() ?? '')).toMatchObject({
      apps: [{ key: 'trello', name: 'Trello', connected: ['personal'] }],
      mcpServers: [],
    });
  });

  it('keeps the tools and the known apps when One cannot list the apps', async () => {
    one.holdApps('personal', ['gmail']);

    const id = await connect('personal');

    one.listApps(false);

    const synced = await t.owner().assistant.syncMcpServer({ id });

    expect(synced).toMatchObject({ status: 'active', lastError: null });
    expect(synced.tools).toHaveLength(2);
    expect(await appsOf(id)).toEqual(['Gmail']);

    await signInMcp(t, t.owner(), id);
    expect(await statusOf(id)).toBe('active');
    expect(await appsOf(id)).toEqual(['Gmail']);
  });

  it('signs in through the app, ready at once, and keeps it to the organisation', async () => {
    const probe = await t.owner().assistant.probeMcpServer({ url: one.url('/mcp') });

    expect(probe).toMatchObject({
      auth: 'oauth',
      serverName: 'Apps',
      oauth: { ready: true, serverApp: true, refused: null },
    });

    await expect(
      t.member().assistant.addMcpServer({ url: one.url('/mcp'), scope: 'org', auth: 'oauth' }),
    ).rejects.toMatchObject({ status: 403, code: 'NOT_ALLOWED' });

    const { id } = await t
      .owner()
      .assistant.addMcpServer({ url: one.url('/mcp'), scope: 'org', auth: 'oauth' });

    const added = await t.owner().assistant.mcpServer({ id });

    expect(added).toMatchObject({ name: 'Apps', status: 'needs_auth', serverApp: true });
    expect(added.iconUrl).toBeNull();

    const other = t.other().assistant;
    const missing = { status: 404, code: 'NOT_FOUND' };

    expect((await other.mcpServers({})).data).toEqual([]);
    await expect(other.mcpServer({ id })).rejects.toMatchObject(missing);
    await expect(other.authorizeMcpServer({ id })).rejects.toMatchObject(missing);
    await expect(other.syncMcpServer({ id })).rejects.toMatchObject(missing);
  });

  it('never signs a custom server in with the app, even one that names One’s sign-in', async () => {
    const custom = await fakeMcp();
    const { app } = config.integrations.one;

    config.integrations.one = { apiUrl: custom.url('/as'), mcpUrl: one.url(''), app };

    try {
      const url = custom.url('/oauth/mcp');
      const probe = await t.owner().assistant.probeMcpServer({ url });

      expect(probe.oauth).toMatchObject({ issuer: custom.url('/as'), serverApp: false });

      const { id, serverApp } = await t.owner().assistant.addMcpServer({ url, auth: 'oauth' });

      expect(serverApp).toBe(false);

      const signIn = await t.owner().assistant.authorizeMcpServer({ id });
      const { searchParams } = new URL(signIn.url);

      expect(searchParams.get('client_id')).toBe('dcr-client');
      expect(searchParams.has('permission_set')).toBe(false);
      expect(searchParams.has('login_hint')).toBe(false);

      await signInMcp(t, t.owner(), id);
      custom.expireTokens();
      await t.owner().assistant.syncMcpServer({ id });

      expect(custom.seen).toMatchObject({ exchanged: 1, refreshed: 1 });
      expect(custom.seen.clients).toEqual([
        { id: 'dcr-client', secret: 'dcr-secret' },
        { id: 'dcr-client', secret: 'dcr-secret' },
      ]);
    } finally {
      await custom.close();
    }
  });

  it('acts for the member, and renews the sign-in when One asks', async () => {
    const id = await connect('personal');

    expect(one.seen.authorizations.at(-1)).toMatchObject({
      clientId: ONE_CLIENT_ID,
      permissionSet: 'perm_sales',
    });
    expect(one.seen.authorizations.at(-1)?.loginHint).toContain('@');

    const active = await t.owner().assistant.mcpServer({ id });

    expect(active.status).toBe('active');
    expect(active.tools.map((tool) => tool.name)).toEqual(['search_tools', 'execute_tool']);
    expect(JSON.stringify(active)).not.toMatch(new RegExp(`${ONE_CLIENT_SECRET}|one-refresh`));

    const { refreshed } = one.seen;

    await ask('slack');

    expect(one.seen.refreshed).toBe(refreshed);
    expect(model.lastToolResult()).toContain('Matched slack in personal');
    expect(systemOf(model.chats().at(-1) ?? { model: '', messages: [] })).toContain(
      `- apps: ${ONE_INSTRUCTIONS}`,
    );

    one.expireTokens();
    await ask('linear');
    expect(one.seen.refreshed).toBe(refreshed + 1);
    expect(model.lastToolResult()).toContain('Matched linear in personal');
  });

  it('asks for a new sign-in only when the member ended the grant', async () => {
    const id = await connect('personal');

    for (const outage of [
      { status: 401, error: 'invalid_client' },
      { status: 429, error: 'slow_down' },
      { status: 500, error: 'server_error' },
    ]) {
      one.expireTokens();
      one.failRefresh(outage);
      await ask('paused');
      expect(model.lastToolResult()).toContain('MCP_UNREACHABLE');
      expect(await statusOf(id)).toBe('active');
    }

    one.failRefresh({ status: 400, error: 'invalid_grant' });
    await ask('revoked');
    expect(model.lastToolResult()).toContain('NEEDS_SIGN_IN');
    expect(await statusOf(id)).toBe('needs_auth');

    one.failRefresh(null);
    await signInMcp(t, t.owner(), id);
    await t.owner().assistant.updateMcpServer({ id, enabled: false });
    expect(await statusOf(id)).toBe('disabled');
    await t.owner().assistant.updateMcpServer({ id, enabled: true });
    expect(await statusOf(id)).toBe('active');
  });

  it("keeps an admin's own apps and the organisation's each in the space picked for it", async () => {
    one.holdApps('personal', ['gmail']);
    one.holdApps('acme', ['slack']);

    const own = await connect('personal');

    one.pickSpace('acme');

    const shared = await connect('org');

    expect(one.seen.authorizations.at(-1)).toMatchObject({
      permissionSet: 'perm_sales',
      loginHint: null,
    });

    await askBoth('invoices');

    one.expireTokens();
    await askBoth('contracts');

    await t.owner().assistant.syncMcpServer({ id: own });
    await t.owner().assistant.syncMcpServer({ id: shared });
    expect(await appsOf(own)).toEqual(['Gmail']);
    expect(await appsOf(shared)).toEqual(['Slack']);
  });

  it('completes the sign-in across the shared SaaS callback hop', async () => {
    config.integrations.oauthCallbackUrl = SHARED_CALLBACK;

    const { id } = await t.owner().assistant.addMcpServer({ url: one.url('/mcp'), auth: 'oauth' });

    const { url } = await t.owner().assistant.authorizeMcpServer({ id });
    const consent = await fetch(url, { redirect: 'manual' });
    const back = new URL(consent.headers.get('location') ?? '');

    expect(`${back.origin}${back.pathname}`).toBe(
      'https://xos-staging.xos.erxes.io/core/v1/mcp-servers/oauth/callback',
    );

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

    expect(done.headers.get('location')).toContain(`connected=${id}`);
    expect(await statusOf(id)).toBe('active');
  });
});
