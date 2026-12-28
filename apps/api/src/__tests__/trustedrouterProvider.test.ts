import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { chat, textOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider } from './fakeModel';
import { useTwoOrgs } from './support';

const KEY = 'sk-tr-key-for-tests-0001';

const listed = (id: string, supported?: string[]) => ({
  id,
  name: id,
  created: 1,
  context_length: 128_000,
  architecture: { input_modalities: ['text'], output_modalities: ['text'] },
  pricing: { prompt: '0.000001', completion: '0.000002' },
  supported_parameters: supported,
});

const LISTING = {
  data: [
    listed('anthropic/claude-sonnet-5.5', ['tools', 'max_tokens']),
    listed('acme/brand-new-chat', ['tools', 'max_tokens']),
    listed('acme/brand-new-writer', ['max_tokens']),
    listed('acme/says-nothing-of-tools'),
    // models.dev says this one takes tools, TrustedRouter's own list says it does not.
    listed('trustedrouter/synth', ['max_tokens']),
  ],
};

const ANSWER = [
  { choices: [{ index: 0, delta: { role: 'assistant', content: 'Hello' }, finish_reason: null }] },
  { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
].map(
  (part) => `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', ...part })}\n\n`,
);

interface Seen {
  url: string | undefined;
  headers: IncomingHttpHeaders;
  body: string;
}

/** TrustedRouter's addresses: the model list is public, the key check and chats need the key. */
const server = (seen: Seen[]) =>
  createServer((req, res) => {
    let body = '';

    req.on('data', (data: Buffer) => {
      body += data.toString();
    });
    req.on('end', () => {
      seen.push({ url: req.url, headers: req.headers, body });

      const json = { 'content-type': 'application/json' };

      if (req.url?.startsWith('/v1/models')) res.writeHead(200, json).end(JSON.stringify(LISTING));
      else if (req.headers.authorization !== `Bearer ${KEY}`)
        res.writeHead(401, json).end(JSON.stringify({ error: { message: 'Invalid API key' } }));
      else if (req.url === '/v1/key') res.writeHead(200, json).end(JSON.stringify({ data: {} }));
      else
        res
          .writeHead(200, { 'content-type': 'text/event-stream' })
          .end(`${ANSWER.join('')}data: [DONE]\n\n`);
    });
  });

describe('TrustedRouter as an AI provider', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const seen: Seen[] = [];
  const fake = server(seen);

  const chats = () =>
    seen
      .filter(({ url }) => url === '/v1/chat/completions')
      .map(({ headers, body }) => ({
        headers,
        body: z.looseObject({ model: z.string() }).parse(JSON.parse(body)),
      }));

  beforeAll(async () => {
    await once(fake.listen(0, '127.0.0.1'), 'listening');

    const address = fake.address();

    if (!address || typeof address === 'string') throw new Error('not listening on a port');

    Object.assign(config.assistant.endpoints, {
      trustedrouter: `http://127.0.0.1:${address.port}/v1`,
    });
    await connectProvider(t.owner(), KEY, 'trustedrouter');
  });

  beforeEach(() => {
    seen.length = 0;
  });

  afterAll(() => {
    Object.assign(config.assistant.endpoints, { trustedrouter: undefined });
    fake.close();
  });

  it('checks a key where a wrong one is refused, not against the public model list', async () => {
    const refused = connectProvider(t.other(), 'sk-tr-wrong', 'trustedrouter');

    await expect(refused).rejects.toMatchObject({ status: 400, code: 'GATEWAY_REFUSED' });
    await expect(refused).rejects.toThrow('the API key was not accepted (401)');
    expect(seen.map(({ url }) => url)).toEqual(['/v1/key']);
  });

  it('lists the models it serves by name, without those that take no tools', async () => {
    const { data } = await t.member().assistant.models({});

    expect(seen.map(({ url }) => url)).toEqual(['/v1/models?output_modalities=text']);
    expect(data).toMatchObject([
      { provider: 'trustedrouter', label: 'TrustedRouter', error: null },
    ]);
    expect(data[0]?.models.map(({ id }) => id)).toEqual([
      'anthropic/claude-sonnet-5.5',
      'acme/brand-new-chat',
    ]);
  });

  it.each(['anthropic/claude-sonnet-5.5', 'acme/brand-new-chat'])(
    'answers a member with %s at its own address, under the name erxes',
    async (model) => {
      const { view } = await chat(t.member(), {
        message: userMessage('Hi'),
        provider: 'trustedrouter',
        model,
      });

      expect(textOf(view)).toBe('Hello');

      const sent = chats().find(({ body }) => body.model === model);

      expect(sent?.headers).toMatchObject({ authorization: `Bearer ${KEY}`, 'x-title': 'erxes' });
      expect(Object.keys(sent?.body ?? {})).toContain('max_tokens');
      expect(Object.keys(sent?.body ?? {})).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/^(provider|plugins|reasoning|store)$/)]),
      );
    },
  );
});
