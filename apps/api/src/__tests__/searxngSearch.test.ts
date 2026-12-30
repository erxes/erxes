import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { chat, resultsOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps } from './fakeModel';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0032';

describe('SearXNG web search', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let server: Server;
  let base = '';
  let calls = 0;
  let mode: 'ok' | 'retry503' | 'forbidden' | 'badjson' | 'huge' = 'ok';

  beforeAll(async () => {
    server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost');

      if (url.pathname === '/searxng/search') {
        calls += 1;

        if (url.searchParams.get('format') !== 'json') {
          res.writeHead(400, { 'content-type': 'text/plain' });
          res.end('format=json required');

          return;
        }

        if (mode === 'retry503' && calls === 1) {
          res.writeHead(503, { 'content-type': 'text/plain' });
          res.end('starting');

          return;
        }

        if (mode === 'forbidden') {
          res.writeHead(403, { 'content-type': 'text/plain' });
          res.end('JSON disabled');

          return;
        }

        if (mode === 'badjson') {
          res.writeHead(200, { 'content-type': 'text/html' });
          res.end('<html>not json</html>');

          return;
        }

        if (mode === 'huge') {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end('x'.repeat(1_050_000));

          return;
        }

        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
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
        );

        return;
      }

      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('Not found');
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
    model.script(inSteps({ tool: 'webSearch', input: { query: 'naadam' } }));
    const forbidden = await ask('Search when forbidden');

    expect(resultsOf(forbidden.view, 'webSearch')).toEqual([
      { ok: false, code: 'SEARCH_FAILED', message: 'Web search failed (403)' },
    ]);

    mode = 'badjson';
    model.script(inSteps({ tool: 'webSearch', input: { query: 'naadam' } }));
    const badJson = await ask('Search when invalid JSON');

    expect(resultsOf(badJson.view, 'webSearch')).toEqual([
      { ok: false, code: 'SEARCH_FAILED', message: 'Unexpected web search response' },
    ]);

    mode = 'huge';
    model.script(inSteps({ tool: 'webSearch', input: { query: 'naadam' } }));

    const huge = await ask('Search when response is oversized').finally(() => {
      Object.assign(config.web, { searxngUrl: undefined });
      mode = 'ok';
    });

    expect(resultsOf(huge.view, 'webSearch')).toEqual([
      { ok: false, code: 'SEARCH_FAILED', message: 'Web search response exceeded 1000000 bytes' },
    ]);
  });
});
