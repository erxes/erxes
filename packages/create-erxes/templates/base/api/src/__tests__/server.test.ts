import { once } from 'node:events';
import { PERMISSIONS_EXTENSION, READS_EXTENSION } from '@erxes/core-contract';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { loggerOptions } from '#/logger.ts';
import { createApp } from '#/server.ts';

const Route = z.object({
  operationId: z.string(),
  summary: z.string().optional(),
  [READS_EXTENSION]: z.literal(true).optional(),
  [PERMISSIONS_EXTENSION]: z.array(z.string()).optional(),
});

const MemberDoc = z.object({
  paths: z.record(z.string(), z.object({ post: Route.optional() })),
});

let base = '';
let server: ReturnType<ReturnType<typeof createApp>['listen']>;

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server = createApp().listen(0, () => resolve());
  });

  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('not listening on a port');

  base = `http://127.0.0.1:${address.port}`;
});

afterAll(() => {
  server.close();
});

describe('server', () => {
  it('answers health checks', async () => {
    expect((await fetch(`${base}/health`)).status).toBe(200);
  });

  it('refuses procedures without a valid session token', async () => {
    const url = `${base}/api/rpc/items/list`;

    expect((await fetch(url, { method: 'POST' })).status).toBe(401);
    expect(
      (await fetch(url, { method: 'POST', headers: { authorization: 'Bearer forged' } })).status,
    ).toBe(401);
  });

  it("refuses a job without core's token", async () => {
    const job = { jobId: 'j1', orgId: 'o1', name: 'items.count', attempt: 1, payload: {} };

    const response = await fetch(`${base}/api/jobs/items.count`, {
      method: 'POST',
      body: JSON.stringify(job),
    });

    expect(response.status).toBe(401);
  });

  it("refuses an agent setup and an event without core's token", async () => {
    const setup = { orgId: 'o1', key: 'helper', instance: 'i1', conversation: 'c1' };
    const event = { id: 'e1', type: 'core.plugin_agent.finished' };

    for (const [path, body] of [
      ['/api/agents/helper/setup', setup],
      ['/api/events', event],
    ] as const) {
      const response = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { authorization: 'Bearer forged' },
        body: JSON.stringify(body),
      });

      expect(response.status).toBe(401);
    }
  });

  it('keeps credentials out of its request logs', async () => {
    const lines: string[] = [];
    const log = pino({ ...loggerOptions, level: 'info' }, { write: (line) => lines.push(line) });
    const logged = createApp(log).listen(0);

    await once(logged, 'listening');

    const address = logged.address();

    if (!address || typeof address === 'string') throw new Error('not listening on a port');

    await fetch(`http://127.0.0.1:${address.port}/health`, {
      headers: {
        authorization: 'Bearer session-secret',
        cookie: 'sid=cookie-secret',
        'x-integration-key': 'integration-secret',
      },
    });
    logged.close();

    await vi.waitFor(() => expect(lines.join('')).toContain('request completed'));
    expect(lines.join('')).not.toMatch(/session-secret|cookie-secret|integration-secret/);
    expect(lines.join('')).toContain('"authorization":"[Redacted]"');
    expect(lines.join('')).toContain('"x-integration-key":"[Redacted]"');
    expect(lines.join('')).toContain('"content-type":"[Redacted]"');
  });

  it('lets web call it from any organisation address', async () => {
    const response = await fetch(`${base}/api/rpc/items/list`, {
      method: 'OPTIONS',
      headers: {
        origin: 'https://acme.app.erxes.io',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization,content-type',
      },
    });

    expect(response.headers.get('access-control-allow-origin')).toBe('https://acme.app.erxes.io');
    expect(response.headers.get('access-control-allow-credentials')).toBeNull();
    expect(response.headers.get('access-control-allow-headers')).toContain('authorization');
  });

  it('tells the assistant what each route does, which only read, and who may call them', async () => {
    const doc = MemberDoc.parse(await (await fetch(`${base}/api/openapi/member.json`)).json());
    const routes = Object.values(doc.paths).flatMap((item) => (item.post ? [item.post] : []));

    expect(routes.filter((route) => !route.summary?.trim())).toEqual([]);
    expect(routes.filter((route) => !route[PERMISSIONS_EXTENSION]?.length)).toEqual([]);
    expect(
      routes
        .filter((route) => route[READS_EXTENSION])
        .map((route) => route.operationId)
        .toSorted(),
    ).toEqual(['items.get', 'items.list']);
  });
});
