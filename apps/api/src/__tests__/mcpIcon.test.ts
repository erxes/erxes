import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { afterAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

const Rpc = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

interface Site {
  serverInfo?: Record<string, unknown>;
  home?: string;
  favicon?: boolean;
}

const readBody = async (req: IncomingMessage) => {
  let raw = '';

  for await (const chunk of req) raw += String(chunk);

  return raw;
};

const answerMcp = async (req: IncomingMessage, res: ServerResponse, site: Site) => {
  const message = Rpc.parse(JSON.parse(await readBody(req)));

  if (message.id === undefined) {
    res.writeHead(202);
    res.end();

    return;
  }

  const result =
    message.method === 'initialize'
      ? {
          protocolVersion: message.params?.protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: 'zernio', title: 'Zernio', version: '1.0.0', ...site.serverInfo },
        }
      : { tools: [] };

  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }));
};

const serveSite = async (site: Site) => {
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;

    if (path === '/mcp' && req.method === 'POST') return void answerMcp(req, res, site);

    if (path === '/' && site.home) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(site.home);

      return;
    }

    if (path === '/favicon.ico' && site.favicon) {
      if (req.method === 'HEAD') {
        res.writeHead(405);
        res.end();

        return;
      }

      res.writeHead(200, { 'content-type': 'image/x-icon' });
      res.end(Buffer.from(PNG, 'base64'));

      return;
    }

    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  }).listen(0, '127.0.0.1');

  await once(server, 'listening');

  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('not listening on a port');

  const base = `http://127.0.0.1:${address.port}`;

  return {
    base,
    mcp: `${base}/mcp`,
    site,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
};

describe('MCP connector logos', { timeout: 60_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const sites: Awaited<ReturnType<typeof serveSite>>[] = [];

  const site = async (options: Site) => {
    const served = await serveSite(options);

    sites.push(served);

    return served;
  };

  afterAll(() => Promise.all(sites.map((served) => served.close())));

  it('uses the icon the server declares, skipping SVG data and unsafe links', async () => {
    const served = await site({
      serverInfo: {
        icons: [
          { src: 'javascript:alert(1)' },
          { src: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', mimeType: 'image/svg+xml' },
          { src: `data:image/png;base64,${PNG}`, mimeType: 'image/png' },
        ],
      },
      home: '<html><head><link rel="icon" href="/ignored.png"></head></html>',
    });

    const probe = await t.member().assistant.probeMcpServer({ url: served.mcp });

    expect(probe).toMatchObject({ serverName: 'Zernio', iconUrl: `data:image/png;base64,${PNG}` });
  });

  it('reads the best <link> icon from the home page and resolves it', async () => {
    const served = await site({
      home: `<!doctype html><html><head>
        <link rel="shortcut icon" href="/favicon.ico">
        <link rel="apple-touch-icon" href="/touch.png">
        <link rel="icon" type="image/png" sizes="32x32" href="static/logo.png?v=2">
      </head><body></body></html>`,
    });

    const server = await t.member().assistant.addMcpServer({ url: served.mcp, auth: 'none' });

    expect(server.iconUrl).toBe(`${served.base}/static/logo.png?v=2`);
  });

  it('falls back to /favicon.ico, asking with GET when HEAD is refused', async () => {
    const served = await site({ favicon: true });

    const probe = await t.member().assistant.probeMcpServer({ url: served.mcp });

    expect(probe.iconUrl).toBe(`${served.base}/favicon.ico`);
  });

  it('gives no icon when nothing answers, never failing the check', async () => {
    const served = await site({
      serverInfo: { websiteUrl: 'http://127.0.0.1:9/', icons: [{ src: 'ftp://x.example/a.png' }] },
    });

    const probe = await t.member().assistant.probeMcpServer({ url: served.mcp });

    expect(probe).toMatchObject({ serverName: 'Zernio', iconUrl: null });
  });

  it('finds the logo of a connector added before it had one when its tools sync', async () => {
    const served = await site({});
    const server = await t.member().assistant.addMcpServer({ url: served.mcp, auth: 'none' });

    expect(server.iconUrl).toBeNull();

    served.site.home = '<html><head><link rel="icon" href="/brand.svg"></head></html>';

    const synced = await t.member().assistant.syncMcpServer({ id: server.id });
    const listed = await t.member().assistant.mcpServers({});

    expect(synced.iconUrl).toBe(`${served.base}/brand.svg`);
    expect(listed.data.find((row) => row.id === server.id)?.iconUrl).toBe(
      `${served.base}/brand.svg`,
    );
  });
});
