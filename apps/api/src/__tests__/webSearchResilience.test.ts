import { once } from 'node:events';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { config } from '~/config';
import { searchWeb } from '~/modules/web/search';

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

const closedPort = async () => {
  const closed = createServer().listen(0);

  await once(closed, 'listening');

  const address = closed.address();

  if (!address || typeof address === 'string') throw new Error('closed server not listening');

  await new Promise<void>((resolve) => closed.close(() => resolve()));

  return address.port;
};

describe('web search fallback resilience', () => {
  let server: Server;
  let base = '';
  let tavilyCalls = 0;
  let braveCalls = 0;

  beforeAll(async () => {
    server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost');

      if (url.pathname === '/searxng/search') {
        res.writeHead(500, { 'content-type': 'text/plain' });
        res.end('upstream error');

        return;
      }

      if (url.pathname === '/tavily') {
        tavilyCalls += 1;

        return json(res, 200, {
          results: [
            {
              title: 'Tavily Fallback',
              url: 'https://tavily.example/result',
              content: 'Tavily snippet',
            },
          ],
        });
      }

      if (url.pathname === '/brave') {
        braveCalls += 1;

        return json(res, 200, {
          web: {
            results: [
              {
                title: 'Brave Fallback',
                url: 'https://brave.example/result',
                description: 'Brave snippet',
              },
            ],
          },
        });
      }

      res.writeHead(404);
      res.end();
    }).listen(0);
    await once(server, 'listening');

    const address = server.address();

    if (!address || typeof address === 'string') throw new Error('not listening on a port');

    base = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('falls back past Tavily coded transport errors to Brave', async () => {
    const prev = {
      allowPrivate: config.outbound.allowPrivate,
      tavilyUrl: config.web.tavilyUrl,
      braveUrl: config.web.braveUrl,
    };

    braveCalls = 0;
    Object.assign(config.outbound, { allowPrivate: true });
    Object.assign(config.web, {
      searxngUrl: `${base}/searxng`,
      tavilyApiKey: 'fallback-tavily-key',
      tavilyUrl: `http://127.0.0.1:${await closedPort()}/tavily`,
      braveApiKey: 'fallback-brave-key',
      braveUrl: `${base}/brave`,
    });

    try {
      const results = await searchWeb('tavily transport fallback', 2);

      expect(braveCalls).toBe(1);
      expect(results).toEqual([
        {
          title: 'Brave Fallback',
          url: 'https://brave.example/result',
          snippet: 'Brave snippet',
        },
      ]);
    } finally {
      Object.assign(config.outbound, { allowPrivate: prev.allowPrivate });
      Object.assign(config.web, {
        searxngUrl: undefined,
        tavilyApiKey: undefined,
        tavilyUrl: prev.tavilyUrl,
        braveApiKey: undefined,
        braveUrl: prev.braveUrl,
      });
    }
  });

  it('does not retry SearXNG after a timeout before falling back to Tavily', async () => {
    const prev = {
      allowPrivate: config.outbound.allowPrivate,
      tavilyUrl: config.web.tavilyUrl,
    };

    tavilyCalls = 0;
    Object.assign(config.outbound, { allowPrivate: true });
    Object.assign(config.web, {
      searxngUrl: `${base}/searxng`,
      tavilyApiKey: 'fallback-tavily-key',
      tavilyUrl: `${base}/tavily`,
    });

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new DOMException('Timed out', 'TimeoutError'));

    try {
      const results = await searchWeb('searxng timeout no retry', 2);

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(tavilyCalls).toBe(1);
      expect(results).toEqual([
        {
          title: 'Tavily Fallback',
          url: 'https://tavily.example/result',
          snippet: 'Tavily snippet',
        },
      ]);
    } finally {
      fetchSpy.mockRestore();
      Object.assign(config.outbound, { allowPrivate: prev.allowPrivate });
      Object.assign(config.web, {
        searxngUrl: undefined,
        tavilyApiKey: undefined,
        tavilyUrl: prev.tavilyUrl,
      });
    }
  });
});
