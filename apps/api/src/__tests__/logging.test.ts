// First, as in main.ts: tracing patches http, express and pg before they load.
import { stopTracing } from '~/instrumentation';
import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { signAccessToken } from '~/http/session';
import { loggerOptions } from '~/logger';
import { createOrganization } from '~/modules/organizations/organizations.service';
import { useTestDatabase } from './db';
import { useTestServer } from './support';

const Line = z.object({
  msg: z.string(),
  level: z.number(),
  code: z.string().optional(),
  requestId: z.string().optional(),
  orgId: z.string().optional(),
  actorId: z.string().optional(),
  trace_id: z.string().optional(),
  span_id: z.string().optional(),
  req: z
    .object({
      method: z.string(),
      url: z.string(),
      headers: z.never().optional(),
    })
    .optional(),
  res: z.object({ statusCode: z.number(), headers: z.never().optional() }).optional(),
});

const lines: string[] = [];
const parsedLines = () => lines.map((line) => Line.parse(JSON.parse(line)));

/** The line pino-http writes when the request ends. */
const completed = (requestId: string | null) =>
  parsedLines().filter(
    (entry) => entry.requestId === requestId && entry.msg === 'request completed',
  );

describe('request logs', () => {
  useTestDatabase();

  const server = useTestServer(
    pino({ ...loggerOptions, level: 'info' }, { write: (line) => lines.push(line) }),
  );

  let token = '';
  let orgId = '';
  let ownerId = '';

  beforeAll(async () => {
    const { organization, owner } = await createOrganization({
      subdomain: 'acme',
      name: 'Acme',
      owner: { email: 'owner@acme.mn', fullName: 'Owner' },
    });

    token = await signAccessToken(owner.id, organization.id);
    orgId = organization.id;
    ownerId = owner.id;
  });

  afterAll(() => stopTracing());

  it('logs one line per request with its request id, trace and caller, without credentials', async () => {
    const response = await fetch(server.url('/core/v1/users'), {
      headers: {
        ...server.headers(token),
        cookie: 'erxes_session=cookie-secret-value',
        'x-integration-key': 'integration-test-value',
        referer: 'https://example.org/?code=referrer-test-value',
        'x-request-id': 'req-logging-test-1',
      },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('x-request-id')).toBe('req-logging-test-1');
    await vi.waitFor(() => expect(completed('req-logging-test-1')).toHaveLength(1));

    const [line] = completed('req-logging-test-1');

    expect(line).toMatchObject({
      orgId,
      actorId: ownerId,
      req: {
        method: 'GET',
        url: '/core/v1/users',
      },
      res: { statusCode: 200 },
    });
    expect(line?.trace_id).toMatch(/^[0-9a-f]{32}$/);
    expect(line?.span_id).toMatch(/^[0-9a-f]{16}$/);

    const output = lines.join('');

    expect(output).not.toContain(token);
    expect(output).not.toContain('cookie-secret-value');
    expect(output).not.toContain('integration-test-value');
    expect(output).not.toContain('referrer-test-value');
  });

  it('gives a request without an id a new one', async () => {
    const response = await fetch(server.url('/core/v1/users'), { headers: server.headers(token) });
    const id = response.headers.get('x-request-id');

    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    await vi.waitFor(() => expect(completed(id)).toHaveLength(1));
  });

  it('writes a 4xx a procedure throws at info, with its code', async () => {
    const response = await fetch(server.url('/core/v1/users/no-such-user'), {
      headers: {
        ...server.headers(token),
        'x-request-id': 'req-logging-test-404',
        'content-disposition': 'attachment; filename="private-test-file"',
      },
    });

    expect(response.status).toBe(404);
    await vi.waitFor(() => expect(completed('req-logging-test-404')).toHaveLength(1));
    expect(parsedLines().filter((entry) => entry.code === 'NOT_FOUND')).toEqual([
      expect.objectContaining({ level: 30 }),
    ]);
    expect(lines.join('')).not.toContain('private-test-file');
  });
});
