import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { html, image, PNG, PNG_DATA, useSites } from './mcpSite';
import { useTwoOrgs } from './support';

const toolNames = (server: { tools: { name: string }[] }) => server.tools.map((tool) => tool.name);

describe('an MCP connector edited while erxes talks to it', { timeout: 60_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const site = useSites();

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
});
