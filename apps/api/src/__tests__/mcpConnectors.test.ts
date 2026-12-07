import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { config } from '~/config';
import { SESSION_COOKIE } from '~/http/cookies';
import { useTestDatabase } from './db';
import { API_KEY, BEARER, type FakeMcp, fakeMcp, signInMcp } from './fakeMcp';
import { type CoreClient, useTwoOrgs } from './support';

describe('MCP connectors', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let mcp: FakeMcp;

  beforeAll(async () => {
    mcp = await fakeMcp();
  });

  afterAll(() => mcp.close());

  const signIn = (api: CoreClient, id: string, user = t.ids.owner) => signInMcp(t, api, id, user);

  const callback = (search: string, cookie = '') =>
    fetch(t.url(`/core/v1/mcp-servers/oauth/callback${search}`), {
      redirect: 'manual',
      headers: { cookie },
    });

  const consentOf = async (id: string) => {
    const { url } = await t.owner().assistant.authorizeMcpServer({ id });
    const consent = await fetch(url, { redirect: 'manual' });

    return new URL(consent.headers.get('location') ?? '').search;
  };

  it('finds an open server and its tools', async () => {
    const probe = await t.member().assistant.probeMcpServer({ url: mcp.url('/open/mcp') });

    expect(probe).toMatchObject({
      auth: 'none',
      authMethods: ['none'],
      serverName: 'Weather',
      oauth: null,
    });
    expect(probe.tools.map((tool) => [tool.name, tool.readOnly])).toEqual([
      ['get_weather', true],
      ['add_note', false],
    ]);
  });

  it('tells a token server, a header server and an OAuth one apart', async () => {
    const bearer = await t.member().assistant.probeMcpServer({ url: mcp.url('/bearer/mcp') });
    const header = await t.member().assistant.probeMcpServer({ url: mcp.url('/header/mcp') });
    const oauth = await t.member().assistant.probeMcpServer({ url: mcp.url('/oauth/mcp') });

    expect(bearer).toMatchObject({ auth: 'bearer', authMethods: ['bearer'], oauth: null });
    expect(header).toMatchObject({ authMethods: ['bearer', 'headers'], oauth: null });
    expect(oauth).toMatchObject({
      auth: 'oauth',
      authMethods: ['oauth', 'bearer'],
      oauth: { issuer: mcp.url('/as'), ready: true, refused: null, scopes: ['notes'] },
    });
    expect(oauth.callbackUrl).toContain('/core/v1/mcp-servers/oauth/callback');
  });

  it('refuses private addresses outside development', async () => {
    config.outbound.allowPrivate = false;

    try {
      await expect(
        t.member().assistant.probeMcpServer({ url: 'https://127.0.0.1/mcp' }),
      ).rejects.toMatchObject({ status: 400, code: 'INVALID_URL' });
    } finally {
      config.outbound.allowPrivate = true;
    }
  });

  it('keeps a token in the vault, checks it live, and refuses a wrong one', async () => {
    await expect(
      t.member().assistant.addMcpServer({
        url: mcp.url('/bearer/mcp'),
        auth: 'bearer',
        bearerToken: 'wrong',
      }),
    ).rejects.toMatchObject({ status: 400, code: 'MCP_REFUSED' });

    const server = await t.member().assistant.addMcpServer({
      url: mcp.url('/bearer/mcp'),
      auth: 'bearer',
      bearerToken: BEARER,
    });

    expect(server).toMatchObject({ status: 'active', scope: 'personal', name: 'Weather' });
    expect(server.tools).toHaveLength(2);
    expect(JSON.stringify(server)).not.toContain(BEARER);
  });

  it('connects a header server with the header it asks for', async () => {
    await expect(
      t.member().assistant.addMcpServer({
        url: mcp.url('/header/mcp'),
        auth: 'headers',
        headers: [{ name: 'X-Api-Key', value: 'wrong' }],
      }),
    ).rejects.toMatchObject({ status: 400, code: 'MCP_REFUSED' });

    const server = await t.member().assistant.addMcpServer({
      url: mcp.url('/header/mcp'),
      auth: 'headers',
      headers: [{ name: 'X-Api-Key', value: API_KEY }],
    });

    expect(server).toMatchObject({ status: 'active', auth: 'headers', name: 'Weather' });
    expect(server.tools).toHaveLength(2);
    expect(JSON.stringify(server)).not.toContain(API_KEY);
  });

  it('shows a member their own connectors and the organisation’s, never another member’s', async () => {
    const shared = await t.owner().assistant.addMcpServer({
      url: mcp.url('/open/mcp'),
      name: 'Shared weather',
      scope: 'org',
      auth: 'none',
    });

    const own = await t.owner().assistant.addMcpServer({
      url: mcp.url('/open/mcp'),
      name: 'Owner only',
      auth: 'none',
    });

    const names = (await t.member().assistant.mcpServers({})).data.map((server) => server.name);

    expect(names).toContain('Shared weather');
    expect(names).not.toContain('Owner only');
    expect(shared.slug).not.toBe(own.slug);
    await expect(t.member().assistant.mcpServer({ id: own.id })).rejects.toMatchObject({
      status: 404,
    });
    expect((await t.other().assistant.mcpServers({})).data).toEqual([]);
  });

  it('lets only assistant managers add or change the organisation’s connectors', async () => {
    await expect(
      t.member().assistant.addMcpServer({ url: mcp.url('/open/mcp'), scope: 'org', auth: 'none' }),
    ).rejects.toMatchObject({ status: 403, code: 'NOT_ALLOWED' });

    const [shared] = (await t.member().assistant.mcpServers({})).data.filter(
      (server) => server.scope === 'org',
    );

    expect(shared?.editable).toBe(false);
    await expect(
      t.member().assistant.removeMcpServer({ id: shared?.id ?? '' }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('turns a connector off and on, renames it, and syncs its tools', async () => {
    const server = await t.member().assistant.addMcpServer({
      url: mcp.url('/open/mcp'),
      name: 'Toggle',
      auth: 'none',
    });

    const off = await t.member().assistant.updateMcpServer({ id: server.id, enabled: false });

    const on = await t.member().assistant.updateMcpServer({
      id: server.id,
      enabled: true,
      name: 'Toggled',
    });

    const synced = await t.member().assistant.syncMcpServer({ id: server.id });

    expect(off.status).toBe('disabled');
    expect(on).toMatchObject({ status: 'active', name: 'Toggled' });
    expect(synced.tools).toHaveLength(2);
    await expect(t.member().assistant.removeMcpServer({ id: server.id })).resolves.toEqual({
      ok: true,
    });
    await expect(t.member().assistant.mcpServer({ id: server.id })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('registers erxes, signs in with PKCE and caches the tools', async () => {
    const server = await t.owner().assistant.addMcpServer({
      url: mcp.url('/oauth/mcp'),
      scope: 'org',
      auth: 'oauth',
    });

    expect(server).toMatchObject({ status: 'needs_auth', clientId: null, tools: [] });

    const back = await signIn(t.owner(), server.id);

    expect(back.headers.get('location')).toContain(
      `/settings/assistant-connectors?connected=${server.id}`,
    );

    const signed = await t.owner().assistant.mcpServer({ id: server.id });

    expect(signed).toMatchObject({ status: 'active', clientId: 'dcr-client', dynamicClient: true });
    expect(signed.tools).toHaveLength(2);
    expect(mcp.seen).toMatchObject({ registered: 1, exchanged: 1 });
  });

  it('comes back to the page that started the sign-in, keeping its query', async () => {
    const server = await t.owner().assistant.addMcpServer({
      url: mcp.url('/oauth/mcp'),
      auth: 'oauth',
    });

    const back = await signInMcp(t, t.owner(), server.id, t.ids.owner, '/assistant?thread=t1');
    const location = new URL(back.headers.get('location') ?? '');

    expect(location.pathname).toBe('/assistant');
    expect(Object.fromEntries(location.searchParams)).toEqual({
      thread: 't1',
      connected: server.id,
    });
  });

  it('drops an earlier sign-in’s error from the page it comes back to', async () => {
    const server = await t.owner().assistant.addMcpServer({
      url: mcp.url('/oauth/mcp'),
      auth: 'oauth',
    });

    const back = await signInMcp(
      t,
      t.owner(),
      server.id,
      t.ids.owner,
      '/assistant?thread=t1&error=denied&connected=old',
    );

    expect(Object.fromEntries(new URL(back.headers.get('location') ?? '').searchParams)).toEqual({
      thread: 't1',
      connected: server.id,
    });
  });

  it('refuses a page to come back to outside the app', async () => {
    const server = await t.owner().assistant.addMcpServer({
      url: mcp.url('/oauth/mcp'),
      auth: 'oauth',
    });

    await Promise.all(
      ['https://evil.com', '//evil.com', '/\\evil.com', 'javascript:alert(1)', '/a\nb'].map(
        (returnTo) =>
          expect(
            t.owner().assistant.authorizeMcpServer({ id: server.id, returnTo }),
          ).rejects.toMatchObject({ status: 400, code: 'INVALID_INPUT' }),
      ),
    );
  });

  it('takes a client id by hand when the server can’t register erxes', async () => {
    const server = await t.owner().assistant.addMcpServer({
      url: mcp.url('/oauth/mcp'),
      auth: 'oauth',
      clientId: 'own-client',
      clientSecret: 'own-secret',
    });

    const registered = mcp.seen.registered;
    const back = await signIn(t.owner(), server.id);

    expect(back.headers.get('location')).toContain('connected=');
    expect(mcp.seen.registered).toBe(registered);
    expect(await t.owner().assistant.mcpServer({ id: server.id })).toMatchObject({
      status: 'active',
      clientId: 'own-client',
      dynamicClient: false,
    });
  });

  it('refuses a callback from another member’s browser', async () => {
    const server = await t.owner().assistant.addMcpServer({
      url: mcp.url('/oauth/mcp'),
      auth: 'oauth',
    });

    const back = await signIn(t.owner(), server.id, t.ids.member);

    expect(back.status).toBe(403);
    expect((await t.owner().assistant.mcpServer({ id: server.id })).status).toBe('needs_auth');
  });

  it('sends a bare callback visit to Settings and refuses a broken sign-in', async () => {
    const bare = await callback('');

    expect(bare.status).toBe(302);
    expect(bare.headers.get('location')).toBe('/settings/assistant-connectors');

    const bad = await callback('?state=bad&code=x');

    expect(bad.status).toBe(400);
    expect(await bad.text()).toBe('This sign-in expired. Start again from Settings.');
  });

  it('keeps a sign-in open for 15 minutes', async () => {
    const slow = await t
      .owner()
      .assistant.addMcpServer({ url: mcp.url('/oauth/mcp'), auth: 'oauth' });

    const late = await t
      .owner()
      .assistant.addMcpServer({ url: mcp.url('/oauth/mcp'), auth: 'oauth' });

    const slowSearch = await consentOf(slow.id);
    const lateSearch = await consentOf(late.id);
    const cookie = `${SESSION_COOKIE}=${await t.token()}`;
    const now = Date.now();

    vi.useFakeTimers({ toFake: ['Date'] });

    try {
      vi.setSystemTime(now + 14 * 60_000);
      expect((await callback(slowSearch, cookie)).headers.get('location')).toContain(
        `connected=${slow.id}`,
      );

      vi.setSystemTime(now + 16 * 60_000);
      const expired = await callback(lateSearch, cookie);

      expect(expired.status).toBe(400);
      expect(await expired.text()).toBe('This sign-in expired. Start again from Settings.');
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets an AI employee key open only the organisation’s connectors', async () => {
    const own = await t.owner().assistant.addMcpServer({
      url: mcp.url('/open/mcp'),
      name: 'Owner private',
      auth: 'none',
    });

    const rules = {
      name: 'Weather key',
      kind: 'regular' as const,
      areas: { contacts: 'read' as const },
      lifetimeDays: null,
    };

    await expect(
      t.owner().apiKeys.create({ ...rules, mcpServers: [own.id] }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_INPUT' });

    const [shared] = (await t.owner().assistant.mcpServers({})).data.filter(
      (server) => server.scope === 'org',
    );

    const { apiKey } = await t.owner().apiKeys.create({ ...rules, mcpServers: [shared?.id ?? ''] });

    expect(apiKey.mcpServers).toEqual([shared?.id]);

    await t.owner().assistant.removeMcpServer({ id: shared?.id ?? '' });

    const after = (await t.owner().apiKeys.list({})).data.find((key) => key.id === apiKey.id);

    expect(after?.mcpServers).toEqual([]);
  });
});
