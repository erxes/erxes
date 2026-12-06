import type { ServerResponse } from 'node:http';
import { describe, expect, it, vi } from 'vite-plus/test';
import { config } from '~/config';
import { logger } from '~/logger';
import { apexOf, sameSite } from '~/modules/mcpClient/iconSite';
import { useTestDatabase } from './db';
import {
  html,
  ICO,
  ICO_DATA,
  image,
  PNG,
  PNG_DATA,
  redirect,
  type Route,
  useSites,
} from './mcpSite';
import { useTwoOrgs } from './support';

const BIG_PNG = Buffer.concat([PNG, Buffer.alloc(70 * 1024, 1)]);

const head = (links: string) => `<!doctype html><html><head>${links}</head><body></body></html>`;

const drip = (res: ServerResponse) => {
  if (res.destroyed) return;

  res.write('<meta name="x" content="y">');
  setTimeout(() => drip(res), 300);
};

const trickle: Route = (_req, res) => {
  res.writeHead(200, { 'content-type': 'text/html' });
  res.write('<html><head><title>slow</title>');
  drip(res);
};

const slow =
  (ms: number, route: Route): Route =>
  (req, res) =>
    void setTimeout(() => void route(req, res), ms);

describe('MCP connector logos', { timeout: 60_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const site = useSites();
  const probe = (url: string) => t.member().assistant.probeMcpServer({ url });

  it('uses a declared raster data icon and skips SVG, script and fake image data', async () => {
    const served = await site({
      serverInfo: {
        icons: [
          { src: 'javascript:alert(1)' },
          { src: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
          { src: `data:image/png;base64,${Buffer.from('not an image').toString('base64')}` },
          { src: PNG_DATA },
        ],
      },
      routes: { '/': html(head('<link rel="icon" href="/ignored.png">')) },
    });

    expect(await probe(served.mcp)).toMatchObject({ serverName: 'Zernio', iconUrl: PNG_DATA });
    expect(served.hits).toEqual([]);
  });

  it('inlines a declared icon from its own site and refuses one from another host', async () => {
    const other = await site({ routes: { '/logo.png': image('image/png', PNG) } });

    const served = await site({ routes: { '/own.ico': image('image/x-icon', ICO) } });

    served.site.serverInfo = {
      icons: [{ src: `${other.base}/logo.png` }, { src: `${served.base}/own.ico` }],
    };

    expect((await probe(served.mcp)).iconUrl).toBe(ICO_DATA);
    expect(other.hits).toEqual([]);
  });

  it('ranks raster page icons, skips SVG and falls past one over 64 KB', async () => {
    const served = await site({
      routes: {
        '/': html(
          head(`<link rel="icon" type="image/svg+xml" href="/logo.svg">
            <link rel="icon" sizes="32x32" href="static/small.png?v=2">
            <link rel="apple-touch-icon" sizes="180x180" href="/touch.png">`),
        ),
        '/touch.png': image('image/png', BIG_PNG),
        '/static/small.png': image('image/png', PNG),
      },
    });

    const server = await t.member().assistant.addMcpServer({ url: served.mcp, auth: 'none' });

    expect(server.iconUrl).toBe(PNG_DATA);
    expect(served.hits).toEqual(['GET /', 'GET /touch.png', 'GET /static/small.png']);
  });

  it('resolves page icons against the URL a redirect ended on', async () => {
    const served = await site({
      routes: {
        '/': redirect('/app/'),
        '/app/': html(head('<link rel="icon" href="logo.png">')),
        '/app/logo.png': image('image/png', PNG),
      },
    });

    expect((await probe(served.mcp)).iconUrl).toBe(PNG_DATA);
    expect(served.hits).toContain('GET /app/logo.png');
  });

  it('never follows a redirect into erxes itself, even when private addresses are allowed', async () => {
    const erxes = await site({ routes: { '/': html(head('<link rel="icon" href="/e.png">')) } });
    const served = await site({ routes: { '/': redirect(`http://localhost:${erxes.port}/`) } });
    const appUrl = config.app.url;

    Object.assign(config.app, { url: `http://localhost:${erxes.port}` });

    const found = await probe(served.mcp).finally(() => Object.assign(config.app, { url: appUrl }));

    expect(config.outbound.allowPrivate).toBe(true);
    expect(found.iconUrl).toBeNull();
    expect(erxes.hits).toEqual([]);
  });

  it('reads the full website address before its origin, without waiting for slower pages', async () => {
    const served = await site({
      routes: {
        '/product/': html(head('<link rel="icon" href="/product.png">')),
        '/product.png': image('image/png', PNG),
        '/': slow(8000, html(head('<link rel="icon" href="/home.ico">'))),
        '/home.ico': image('image/x-icon', ICO),
      },
    });

    served.site.serverInfo = { websiteUrl: `${served.base}/product/` };

    const started = Date.now();
    const found = await probe(served.mcp);

    expect(found.iconUrl).toBe(PNG_DATA);
    expect(Date.now() - started).toBeLessThan(4000);
  });

  it('takes /favicon.ico with one GET only when it is a real image', async () => {
    const icon = await site({ routes: { '/favicon.ico': image('image/vnd.microsoft.icon', ICO) } });
    const page = await site({ routes: { '/favicon.ico': html('<html></html>') } });

    const fake = await site({
      routes: { '/favicon.ico': image('image/x-icon', Buffer.from('hi')) },
    });

    expect((await probe(icon.mcp)).iconUrl).toBe(ICO_DATA);
    expect(icon.hits).toEqual(['GET /', 'GET /favicon.ico']);
    expect((await probe(page.mcp)).iconUrl).toBeNull();
    expect((await probe(fake.mcp)).iconUrl).toBeNull();
  });

  it('stops a page that never ends at the deadline, skips /favicon.ico and logs it', async () => {
    const warn = vi.spyOn(logger, 'warn');

    const served = await site({
      routes: { '/': trickle, '/favicon.ico': image('image/x-icon', ICO) },
    });

    const started = Date.now();
    const found = await probe(served.mcp);
    const warned = [...warn.mock.calls];

    warn.mockRestore();

    expect(found).toMatchObject({ serverName: 'Zernio', iconUrl: null });
    expect(Date.now() - started).toBeLessThan(12_000);
    expect(served.hits).toEqual(['GET /']);
    expect(warned).toContainEqual([{ url: served.mcp }, 'MCP icon lookup ran out of time']);
  });

  it('finds the logo of a connector added before it had one when its tools sync', async () => {
    const served = await site({});
    const server = await t.member().assistant.addMcpServer({ url: served.mcp, auth: 'none' });

    expect(server.iconUrl).toBeNull();

    served.site.routes = {
      '/': html(head('<link rel="icon" href="/brand.png">')),
      '/brand.png': image('image/png', PNG),
    };

    const synced = await t.member().assistant.syncMcpServer({ id: server.id });
    const listed = await t.member().assistant.mcpServers({});

    expect(synced.iconUrl).toBe(PNG_DATA);
    expect(listed.data.find((row) => row.id === server.id)?.iconUrl).toBe(PNG_DATA);
  });
});

const at = (url: string) => new URL(url);

describe('the site an icon may come from', () => {
  it('probes a shared hosting subdomain only on its own origin', () => {
    expect(apexOf(at('https://foo.github.io/mcp'))).toBeNull();
    expect(apexOf(at('https://docs.vendor.vercel.app/mcp'))).toBeNull();
    expect(sameSite(at('https://bar.github.io/x.png'), at('https://foo.github.io/mcp'))).toBe(
      false,
    );
    expect(sameSite(at('https://github.io/x.png'), at('https://foo.github.io/mcp'))).toBe(false);
  });

  it('treats subdomains of one registrable domain as one site', () => {
    expect(apexOf(at('https://mcp.zernio.com/mcp'))).toBe('https://zernio.com');
    expect(apexOf(at('https://mcp.shop.com.mn/mcp'))).toBe('https://shop.com.mn');
    expect(sameSite(at('https://cdn.zernio.com/a.png'), at('https://mcp.zernio.com/mcp'))).toBe(
      true,
    );
    expect(sameSite(at('https://evil.example/a.png'), at('https://mcp.zernio.com/mcp'))).toBe(
      false,
    );
  });
});
