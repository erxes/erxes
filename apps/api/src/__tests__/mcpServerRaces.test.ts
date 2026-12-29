import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { type FakeMcp, fakeMcp, signInMcp } from './fakeMcp';
import { html, image, PNG, PNG_DATA, useSites } from './mcpSite';
import { useTwoOrgs } from './support';

const toolNames = (server: { tools: { name: string }[] }) => server.tools.map((tool) => tool.name);

describe('an MCP connector edited while erxes talks to it', { timeout: 60_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const site = useSites();
  let mcp: FakeMcp;

  beforeAll(async () => {
    mcp = await fakeMcp();
  });

  afterAll(() => mcp.close());

  const branded = () =>
    site({
      tools: ['new_tool'],
      routes: {
        '/': html('<html><head><link rel="icon" href="/n.png"></head></html>'),
        '/n.png': image('image/png', PNG),
      },
    });

  it('keeps an address changed during a sync instead of the old server tools', async () => {
    const next = await branded();
    const old = await site({ tools: ['old_tool'] });
    const added = await t.member().assistant.addMcpServer({ url: old.mcp, auth: 'none' });

    old.site.onTools = async () => {
      old.site.onTools = undefined;
      await t.member().assistant.updateMcpServer({ id: added.id, url: next.mcp });
    };

    const synced = await t.member().assistant.syncMcpServer({ id: added.id });

    expect(synced).toMatchObject({ url: next.mcp, iconUrl: PNG_DATA });
    expect(toolNames(synced)).toEqual(['new_tool']);
  });

  it('keeps a connector off that is turned off during a sync', async () => {
    const served = await site({ tools: ['a_tool'] });
    const { id } = await t.member().assistant.addMcpServer({ url: served.mcp, auth: 'none' });

    served.site.onTools = async () => {
      served.site.onTools = undefined;
      await t.member().assistant.updateMcpServer({ id, enabled: false });
    };

    expect((await t.member().assistant.syncMcpServer({ id })).status).toBe('disabled');
  });

  it('keeps an address changed while another edit re-checks the old one', async () => {
    const next = await branded();
    const old = await site({ tools: ['old_tool'] });
    const added = await t.member().assistant.addMcpServer({ url: old.mcp, auth: 'none' });

    old.site.onTools = async () => {
      old.site.onTools = undefined;
      await t.member().assistant.updateMcpServer({ id: added.id, url: next.mcp });
    };

    const updated = await t
      .member()
      .assistant.updateMcpServer({ id: added.id, name: 'Renamed', enabled: true });

    expect(updated).toMatchObject({ name: 'Renamed', url: next.mcp, iconUrl: PNG_DATA });
    expect(toolNames(updated)).toEqual(['new_tool']);
  });

  it('serialises concurrent OAuth token refreshes on rotating refresh tokens', async () => {
    mcp.setLifetime(30);
    mcp.setRefreshDelay(80);

    try {
      const server = await t.owner().assistant.addMcpServer({
        url: mcp.url('/oauth/mcp'),
        name: 'Rotating',
        auth: 'oauth',
      });

      await signInMcp(t, t.owner(), server.id);

      const before = mcp.seen.refreshed;

      const results = await Promise.all([
        t.owner().assistant.syncMcpServer({ id: server.id }),
        t.owner().assistant.syncMcpServer({ id: server.id }),
        t.owner().assistant.syncMcpServer({ id: server.id }),
      ]);

      expect(results.every((row) => row.status === 'active')).toBe(true);
      expect(mcp.seen.refreshed - before).toBe(1);
    } finally {
      mcp.setRefreshDelay(0);
      mcp.setLifetime(3600);
    }
  });

  it('keeps an OAuth connector active during a transient token server outage', async () => {
    const server = await t.owner().assistant.addMcpServer({
      url: mcp.url('/oauth/mcp'),
      name: 'Outage',
      auth: 'oauth',
    });

    await signInMcp(t, t.owner(), server.id);
    mcp.expireTokens();
    mcp.failRefreshWith('server_error');

    try {
      await expect(t.owner().assistant.syncMcpServer({ id: server.id })).rejects.toMatchObject({
        code: 'MCP_UNREACHABLE',
      });
      expect((await t.owner().assistant.mcpServer({ id: server.id })).status).toBe('active');
    } finally {
      mcp.failRefreshWith(null);
    }

    const recovered = await t.owner().assistant.syncMcpServer({ id: server.id });

    expect(recovered.status).toBe('active');
  });
});
