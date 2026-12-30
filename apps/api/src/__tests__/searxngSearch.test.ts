import { once } from 'node:events';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { OutboundError } from '~/lib/outbound';
import { searchWeb } from '~/modules/web/search';
import { chat, resultsOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps } from './fakeModel';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0032';

const reply = (res: ServerResponse, status: number, body: string, type = 'text/plain') => {
  res.writeHead(status, { 'content-type': type });
  res.end(body);
};

const deferred = () => {
  let done: (() => void) | undefined;

  const promise = new Promise<void>((resolve) => {
    done = resolve;
  });

  return { promise, resolve: () => done?.() };
};

describe('SearXNG web search', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let server: Server;
  let base = '';
  let calls = 0;
  let tavilyCalls = 0;
  let inFlight = 0;
  let maxInFlight = 0;
  let hold: Promise<void> | null = null;
  let onInFlight: ((count: number) => void) | null = null;
  let mode: 'ok' | 'retry503' | 'forbidden' | 'badjson' | 'huge' | 'empty' | 'error500' = 'ok';

  beforeAll(async () => {
    server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost');

      if (url.pathname === '/tavily') {
        tavilyCalls += 1;

        return reply(
          res,
          200,
          JSON.stringify({
            results: [
              {
                title: 'Tavily Fallback',
                url: 'https://fallback.example/result',
                content: 'Fallback snippet',
              },
            ],
          }),
          'application/json',
        );
      }

      if (url.pathname === '/searxng/search') {
        calls += 1;
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        onInFlight?.(inFlight);

        const respond = () => {
          inFlight -= 1;

          if (url.searchParams.get('format') !== 'json')
            return reply(res, 400, 'format=json required');

          if (mode === 'retry503' && calls === 1) return reply(res, 503, 'starting');

          if (mode === 'error500') return reply(res, 500, 'upstream error');

          if (mode === 'forbidden') return reply(res, 403, 'JSON disabled');

          if (mode === 'badjson') return reply(res, 200, '<html>not json</html>', 'text/html');

          if (mode === 'huge') return reply(res, 200, 'x'.repeat(1_050_000), 'application/json');

          if (mode === 'empty') {
            return reply(
              res,
              200,
              JSON.stringify({ results: [], unresponsive_engines: [['bing', 'timeout']] }),
              'application/json',
            );
          }

          return reply(
            res,
            200,
            JSON.stringify({
              results: [
                { title: 'Ignored JS', url: 'javascript:alert(1)', content: 'bad' },
                {
                  title: '  Naadam   SearXNG  ',
                  url: 'https://visit.example/naadam',
                  content: `  Results for ${url.searchParams.get('q')}  `,
                },
                {
                  title: 'Duplicate Naadam',
                  url: 'https://visit.example/naadam',
                  content: 'duplicate',
                },
                { title: 'Naadam Wiki', url: 'https://wiki.example/Naadam', content: null },
              ],
            }),
            'application/json',
          );
        };

        if (hold) {
          void hold.then(respond);

          return;
        }

        respond();

        return;
      }

      reply(res, 404, 'Not found');
    }).listen(0);
    await once(server, 'listening');

    const address = server.address();

    if (!address || typeof address === 'string') throw new Error('not listening on a port');

    base = `http://127.0.0.1:${address.port}`;
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterAll(async () => {
    await model.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const ask = (text: string) => chat(t.owner(), { message: userMessage(text), model: 'kimi-k3' });

  it('uses SEARXNG_URL even when private outbound addresses are blocked, retries transient 503, and keeps readWebPage blocked', async () => {
    const allowed = config.outbound.allowPrivate;

    calls = 0;
    mode = 'retry503';
    Object.assign(config.outbound, { allowPrivate: false });
    Object.assign(config.web, {
      searxngUrl: `${base}/searxng`,
      tavilyApiKey: 'ignored-when-searxng-set',
    });

    model.script(
      inSteps(
        { tool: 'webSearch', input: { query: 'naadam 2026', limit: 2 } },
        { tool: 'readWebPage', input: { url: `${base}/naadam` } },
      ),
    );

    const { view } = await ask('Search with SearXNG').finally(() => {
      Object.assign(config.outbound, { allowPrivate: allowed });
      Object.assign(config.web, { searxngUrl: undefined, tavilyApiKey: undefined });
      mode = 'ok';
    });

    expect(calls).toBe(2);
    expect(resultsOf(view, 'webSearch')).toEqual([
      {
        ok: true,
        results: [
          {
            title: 'Naadam SearXNG',
            url: 'https://visit.example/naadam',
            snippet: 'Results for naadam 2026',
          },
          { title: 'Naadam Wiki', url: 'https://wiki.example/Naadam', snippet: '' },
        ],
      },
    ]);
    expect(resultsOf(view, 'readWebPage')).toEqual([
      { ok: false, code: 'READ_FAILED', message: 'Use an https address' },
    ]);
  });

  it('accepts a SEARXNG_URL ending in /search and turns upstream errors into SEARCH_FAILED refusals', async () => {
    calls = 0;
    mode = 'ok';
    Object.assign(config.web, { searxngUrl: `${base}/searxng/search` });
    model.script(inSteps({ tool: 'webSearch', input: { query: 'naadam' } }));

    const okRun = await ask('Search direct path');

    expect(calls).toBe(1);
    expect(resultsOf(okRun.view, 'webSearch')[0]).toMatchObject({ ok: true });

    mode = 'forbidden';
    model.script(inSteps({ tool: 'webSearch', input: { query: 'naadam error' } }));
    const forbidden = await ask('Search when forbidden');

    expect(resultsOf(forbidden.view, 'webSearch')).toEqual([
      { ok: false, code: 'SEARCH_FAILED', message: 'Web search failed (403)' },
    ]);

    mode = 'badjson';
    model.script(inSteps({ tool: 'webSearch', input: { query: 'naadam error' } }));
    const badJson = await ask('Search when invalid JSON');

    expect(resultsOf(badJson.view, 'webSearch')).toEqual([
      { ok: false, code: 'SEARCH_FAILED', message: 'Unexpected web search response' },
    ]);

    mode = 'huge';
    model.script(inSteps({ tool: 'webSearch', input: { query: 'naadam error' } }));

    const huge = await ask('Search when response is oversized').finally(() => {
      Object.assign(config.web, { searxngUrl: undefined });
      mode = 'ok';
    });

    expect(resultsOf(huge.view, 'webSearch')).toEqual([
      { ok: false, code: 'SEARCH_FAILED', message: 'Web search response exceeded 1000000 bytes' },
    ]);
  });

  it('caches normalized queries, skips caching empty responses, and falls back to Tavily on failure or empty', async () => {
    calls = 0;
    tavilyCalls = 0;
    mode = 'ok';
    Object.assign(config.web, { searxngUrl: `${base}/searxng` });

    try {
      model.script(
        inSteps({ tool: 'webSearch', input: { query: '  Ulaanbaatar   Weather ', limit: 1 } }),
      );
      const first = await ask('First weather search');

      model.script(
        inSteps({ tool: 'webSearch', input: { query: 'ulaanbaatar weather', limit: 2 } }),
      );
      const cached = await ask('Cached weather search');

      expect(calls).toBe(1);
      expect(resultsOf(first.view, 'webSearch')[0]).toMatchObject({
        ok: true,
        results: [{ url: 'https://visit.example/naadam' }],
      });
      expect(resultsOf(cached.view, 'webSearch')[0]).toMatchObject({
        ok: true,
        results: [{ url: 'https://visit.example/naadam' }, { url: 'https://wiki.example/Naadam' }],
      });

      mode = 'empty';
      model.script(inSteps({ tool: 'webSearch', input: { query: 'transient empty' } }));
      const empty = await ask('Empty search');

      expect(resultsOf(empty.view, 'webSearch')).toEqual([{ ok: true, results: [] }]);

      mode = 'ok';
      model.script(inSteps({ tool: 'webSearch', input: { query: 'transient empty' } }));
      const recovered = await ask('Recovered search');

      expect(calls).toBe(3);
      expect(resultsOf(recovered.view, 'webSearch')[0]).toMatchObject({ ok: true });

      Object.assign(config.web, {
        tavilyApiKey: 'fallback-tavily-key',
        tavilyUrl: `${base}/tavily`,
      });
      mode = 'error500';
      model.script(inSteps({ tool: 'webSearch', input: { query: 'fallback on error' } }));
      const onError = await ask('Fallback on 500');

      mode = 'empty';
      model.script(inSteps({ tool: 'webSearch', input: { query: 'fallback on empty' } }));
      const onEmpty = await ask('Fallback on empty');

      const fallbackResult = [
        {
          ok: true,
          results: [
            {
              title: 'Tavily Fallback',
              url: 'https://fallback.example/result',
              snippet: 'Fallback snippet',
            },
          ],
        },
      ];

      expect(tavilyCalls).toBe(2);
      expect(resultsOf(onError.view, 'webSearch')).toEqual(fallbackResult);
      expect(resultsOf(onEmpty.view, 'webSearch')).toEqual(fallbackResult);
    } finally {
      Object.assign(config.web, { searxngUrl: undefined, tavilyApiKey: undefined });
      mode = 'ok';
    }
  });

  it('deduplicates concurrent queries, caps upstream concurrency, and rejects queue overflow', async () => {
    calls = 0;
    inFlight = 0;
    maxInFlight = 0;
    mode = 'ok';
    Object.assign(config.web, { searxngUrl: `${base}/searxng` });

    try {
      const dedupeGate = deferred();

      hold = dedupeGate.promise;
      onInFlight = (count) => {
        if (count === 1) dedupeGate.resolve();
      };

      const [first, second] = await Promise.all([
        searchWeb('Concurrent Topic', 2),
        searchWeb('  concurrent   topic ', 1),
      ]);

      expect(calls).toBe(1);
      expect(first).toHaveLength(2);
      expect(second).toHaveLength(1);

      calls = 0;
      maxInFlight = 0;
      const burstGate = deferred();

      hold = burstGate.promise;
      onInFlight = (count) => {
        if (count === 6) burstGate.resolve();
      };

      const settled = await Promise.allSettled(
        Array.from({ length: 32 }, (_, index) => searchWeb(`burst-query-${index}`, 2)),
      );

      const fulfilled = settled.filter((item) => item.status === 'fulfilled');
      const rejected = settled.filter((item) => item.status === 'rejected');

      expect(maxInFlight).toBe(6);
      expect(calls).toBe(30);
      expect(fulfilled).toHaveLength(30);
      expect(rejected).toHaveLength(2);
      expect(rejected.every((item) => item.reason instanceof OutboundError)).toBe(true);
      expect(rejected.map((item) => String(item.reason))).toEqual([
        'Error: The search engine is busy; try again in a minute',
        'Error: The search engine is busy; try again in a minute',
      ]);
    } finally {
      hold = null;
      onInFlight = null;
      Object.assign(config.web, { searxngUrl: undefined });
    }
  });
});
