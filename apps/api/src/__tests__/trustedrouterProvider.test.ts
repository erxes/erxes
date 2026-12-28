import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import { completeSimple } from '@earendil-works/pi-ai/compat';
import { MODEL_PROVIDERS } from '@erxes/integrations/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { buildModelCatalog } from '~/modules/assistant/modelCatalog';
import { modelThinking } from '~/modules/assistant/modelThinking';
import { fetchProviderModels } from '~/modules/assistant/providerModels';
import { defaultModelOf, modelOf, providerLabel, runAuth } from '~/modules/assistant/providers';

const KEY = 'sk-tr-key-for-tests-0001';
const { trustedrouter } = MODEL_PROVIDERS;

const listed = (id: string, supported: string[]) => ({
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

describe('TrustedRouter as an AI provider', () => {
  const seen: Seen[] = [];
  const fake = server(seen);
  let baseUrl = '';

  const client = (apiKey = KEY) => trustedrouter.client({ apiKey }, { baseUrl });
  const key = () => ({ ...client(), provider: 'trustedrouter' });

  beforeAll(async () => {
    await once(fake.listen(0, '127.0.0.1'), 'listening');

    const address = fake.address();

    if (!address || typeof address === 'string') throw new Error('not listening on a port');

    baseUrl = `http://127.0.0.1:${address.port}/v1`;
  });

  beforeEach(() => {
    seen.length = 0;
  });

  afterAll(() => {
    fake.close();
  });

  it('checks a key where a wrong one is refused, not against the public model list', async () => {
    await trustedrouter.verify(client());
    expect(seen.map(({ url }) => url)).toEqual(['/v1/key']);
    await expect(trustedrouter.verify(client('sk-tr-wrong'))).rejects.toThrow(
      'the API key was not accepted (401)',
    );
  });

  it('lists the models it serves, without those that take no tools', async () => {
    const { entries, error } = await fetchProviderModels(key());

    expect(error).toBeNull();
    expect(seen[0]?.url).toBe('/v1/models?output_modalities=text');
    expect(buildModelCatalog('trustedrouter', entries, []).map(({ id }) => id)).toEqual([
      'anthropic/claude-sonnet-5.5',
      'acme/brand-new-chat',
    ]);
    expect(buildModelCatalog('openrouter', entries, []).map(({ id }) => id)).toContain(
      'acme/brand-new-writer',
    );
  });

  it.each(['anthropic/claude-sonnet-5.5', 'trustedrouter/auto', 'acme/brand-new-chat'])(
    'runs %s at its own address, under the name erxes',
    async (id) => {
      const model = modelOf(key(), id);

      if (!model) throw new Error(`${id} is not in the catalog`);

      const answer = await completeSimple(
        model,
        { messages: [{ role: 'user', content: 'Hi', timestamp: 0 }] },
        { ...runAuth(key()), maxTokens: 64, reasoning: 'high' },
      );

      const [sent] = seen;
      const body = z.looseObject({ model: z.string() }).parse(JSON.parse(sent?.body ?? '{}'));

      expect(answer.content).toMatchObject([{ type: 'text', text: 'Hello' }]);
      expect(sent?.url).toBe('/v1/chat/completions');
      expect(sent?.headers).toMatchObject({ authorization: `Bearer ${KEY}`, 'x-title': 'erxes' });
      expect(body).toMatchObject({ model: id, max_tokens: 64 });
      expect(Object.keys(body)).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/^(provider|plugins|reasoning|store)$/)]),
      );
    },
  );

  it('names itself and offers the thinking levels of its default model', () => {
    const model = defaultModelOf('trustedrouter');

    expect(providerLabel('trustedrouter')).toBe('TrustedRouter');
    expect(model && modelThinking('trustedrouter', model)).toMatchObject({
      kind: 'effort',
      levels: ['low', 'medium', 'high', 'xhigh', 'max'],
    });
  });
});
