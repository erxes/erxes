import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { afterAll } from 'vite-plus/test';
import { z } from 'zod';

const Rpc = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});

export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

export const PNG_DATA = `data:image/png;base64,${PNG.toString('base64')}`;

export const ICO = Buffer.concat([Buffer.from([0, 0, 1, 0, 1, 0]), Buffer.alloc(40, 7)]);

export const ICO_DATA = `data:image/x-icon;base64,${ICO.toString('base64')}`;

export type Route = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;

export interface Site {
  serverInfo?: Record<string, unknown>;
  tools?: string[];
  onTools?: () => Promise<void>;
  routes?: Record<string, Route>;
}

export const html =
  (body: string): Route =>
  (_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(body);
  };

export const image =
  (type: string, bytes: Buffer): Route =>
  (_req, res) => {
    res.writeHead(200, { 'content-type': type });
    res.end(bytes);
  };

export const redirect =
  (location: string): Route =>
  (_req, res) => {
    res.writeHead(302, { location });
    res.end();
  };

const readBody = async (req: IncomingMessage) => {
  let raw = '';

  for await (const chunk of req) raw += String(chunk);

  return raw;
};

const resultOf = async (site: Site, message: z.infer<typeof Rpc>) => {
  if (message.method === 'initialize') {
    return {
      protocolVersion: message.params?.protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: 'zernio', title: 'Zernio', version: '1.0.0', ...site.serverInfo },
    };
  }

  await site.onTools?.();

  return {
    tools: (site.tools ?? []).map((name) => ({ name, inputSchema: { type: 'object' } })),
  };
};

const answerMcp = async (req: IncomingMessage, res: ServerResponse, site: Site) => {
  const message = Rpc.parse(JSON.parse(await readBody(req)));

  if (message.id === undefined) {
    res.writeHead(202);
    res.end();

    return;
  }

  const result = await resultOf(site, message);

  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }));
};

const notFound = (res: ServerResponse) => {
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('Not found');
};

const serveSite = async (site: Site, host: string) => {
  const hits: string[] = [];

  const server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;

    if (path === '/mcp')
      return void (req.method === 'POST' ? answerMcp(req, res, site) : notFound(res));

    hits.push(`${req.method ?? ''} ${path}`);

    const route = site.routes?.[path];

    if (route) return void route(req, res);

    notFound(res);
  }).listen(0, host);

  await once(server, 'listening');

  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('not listening on a port');

  const base = `http://${host === '::1' ? '[::1]' : host}:${address.port}`;

  return {
    base,
    port: address.port,
    mcp: `${base}/mcp`,
    site,
    hits,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
};

export const useSites = () => {
  const served: Awaited<ReturnType<typeof serveSite>>[] = [];

  afterAll(() => Promise.all(served.map((site) => site.close())));

  return async (site: Site, host = '127.0.0.1') => {
    const started = await serveSite(site, host);

    served.push(started);

    return started;
  };
};
