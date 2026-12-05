import { once } from 'node:events';
import { createServer } from 'node:http';
import { agents, assistantSettings } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { customProviders } from '~/envFields';
import { chat, textOf, userMessage } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import { fakeModel } from './fakeModel';
import { useTwoOrgs } from './support';

const KEY = 'local-vllm-key-for-tests-0001';

const parsed = (providers: unknown) => customProviders.safeParse(JSON.stringify(providers));

describe('ASSISTANT_CUSTOM_PROVIDERS', () => {
  it('reads keyless and keyed servers, with defaults and the base URL trimmed', () => {
    expect(
      parsed([
        { id: 'ollama', name: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1/' },
        {
          id: 'proxy',
          name: 'Internal Proxy',
          baseUrl: 'https://llm.example.com',
          apiKey: 'secret',
          api: 'anthropic-messages',
          models: ['claude-x'],
          headers: { 'x-team': 'ops' },
        },
      ]).data,
    ).toEqual([
      {
        id: 'ollama',
        name: 'Ollama',
        baseUrl: 'http://127.0.0.1:11434/v1',
        apiKey: undefined,
        api: 'openai-completions',
        models: [],
        headers: {},
        discoverModels: true,
        exclusive: false,
      },
      {
        id: 'proxy',
        name: 'Internal Proxy',
        baseUrl: 'https://llm.example.com',
        apiKey: 'secret',
        api: 'anthropic-messages',
        models: ['claude-x'],
        headers: { 'x-team': 'ops' },
        discoverModels: true,
        exclusive: false,
      },
    ]);
    expect(customProviders.parse(undefined)).toEqual([]);
  });

  it.each([
    ['text that is not JSON', 'not json', 'JSON'],
    ['an id with capitals', [{ id: 'My-LLM', name: 'x', baseUrl: 'http://a.test' }], 'id'],
    ['a built-in id', [{ id: 'openai', name: 'x', baseUrl: 'http://a.test' }], 'built-in'],
    [
      'the same id twice',
      [
        { id: 'local', name: 'a', baseUrl: 'http://a.test' },
        { id: 'local', name: 'b', baseUrl: 'http://b.test' },
      ],
      'used twice',
    ],
    ['an address that is not http', [{ id: 'local', name: 'x', baseUrl: 'ftp://a.test' }], ''],
    ['a blank name', [{ id: 'local', name: ' ', baseUrl: 'http://a.test' }], ''],
  ])('refuses %s', (_, value, message) => {
    const result = customProviders.safeParse(
      typeof value === 'string' ? value : JSON.stringify(value),
    );

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message).join(' ')).toContain(message);
  });
});

describe('AI providers the server names in ASSISTANT_CUSTOM_PROVIDERS', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let keyed: Awaited<ReturnType<typeof fakeModel>>;
  let keyless: Awaited<ReturnType<typeof fakeModel>>;

  beforeAll(async () => {
    keyed = await fakeModel(KEY);
    keyed.models(['qwen-32b', 'text-embedding-3']);
    keyless = await fakeModel(null);
    keyless.models([], 404);

    const servers = parsed([
      { id: 'vllm', name: 'Local vLLM', baseUrl: keyed.url, apiKey: KEY },
      {
        id: 'ollama',
        name: 'Ollama',
        baseUrl: `${keyless.url}/`,
        models: ['llama-5'],
        headers: { 'x-team': 'ops' },
      },
    ]);

    Object.assign(config.assistant, { customProviders: servers.data });
  });

  afterAll(async () => {
    Object.assign(config.assistant, { customProviders: [] });
    await keyed.close();
    await keyless.close();
  });

  it('offers them to every organisation by name, with their listed and configured models', async () => {
    const providers = [
      { provider: 'vllm', label: 'Local vLLM' },
      { provider: 'ollama', label: 'Ollama' },
    ];

    expect((await t.member().assistant.providers({})).data).toEqual(providers);
    expect((await t.other().assistant.providers({})).data).toEqual(providers);

    const listed = (await t.member().assistant.models({})).data;

    expect(listed.map(({ provider, label, error }) => ({ provider, label, error }))).toEqual([
      { ...providers[0], error: null },
      { ...providers[1], error: null },
    ]);
    expect(listed[0]?.models.map((model) => model.id)).toEqual(['qwen-32b']);
    expect(listed[1]?.models).toMatchObject([{ id: 'llama-5', recommended: true }]);
    expect(keyed.headers.at(-1)?.authorization).toBe(`Bearer ${KEY}`);
    expect(keyless.headers.at(-1)?.authorization).toBeUndefined();
    expect(keyless.headers.at(-1)?.['x-team']).toBe('ops');
  });

  it('says why a server without a model list or configured models has none', async () => {
    keyed.models([], 404);

    const [vllm] = (await t.member().assistant.models({})).data;

    expect(vllm).toMatchObject({ provider: 'vllm', models: [] });
    expect(vllm?.error).toContain('Local vLLM has no model list endpoint (404)');

    keyed.models(['qwen-32b']);
  });

  it('asks for a model when the server names none and nothing is picked', async () => {
    await expect(t.member().assistant.send({ message: userMessage('Hi') })).rejects.toMatchObject({
      status: 400,
      code: 'ASSISTANT_NO_CONNECTION',
    });
    await expect(t.member().assistant.send({ message: userMessage('Hi') })).rejects.toThrow(
      'Pick a Local vLLM model',
    );
  });

  it('answers on a keyed server with the model a member picks from its list', async () => {
    keyed.script(() => ({ text: 'Hello from vLLM' }));

    const { view } = await chat(t.member(), {
      message: userMessage('Hi'),
      provider: 'vllm',
      model: 'qwen-32b',
    });

    expect(textOf(view)).toBe('Hello from vLLM');
    expect(keyed.chats().at(-1)?.model).toBe('qwen-32b');
  });

  it('saves a server model as the default, and answers on a keyless server with it', async () => {
    const owner = t.owner();

    await expect(
      owner.assistant.updateSettings({ defaultProvider: 'nowhere', defaultModel: 'x' }),
    ).rejects.toMatchObject({ status: 404 });

    await owner.assistant.updateSettings({ defaultProvider: 'ollama', defaultModel: 'llama-5' });

    const [row] = await adminDb()
      .select()
      .from(assistantSettings)
      .where(eq(assistantSettings.orgId, t.ids.org));

    expect(row).toMatchObject({ defaultProvider: 'ollama', defaultModel: 'llama-5' });

    keyless.script(() => ({ text: 'Hello from Ollama' }));

    const { view } = await chat(t.member(), { message: userMessage('Hi there') });

    expect(textOf(view)).toBe('Hello from Ollama');
    expect(keyless.chats().at(-1)?.model).toBe('llama-5');
    expect(keyless.headers.filter((sent) => sent.authorization ?? sent['x-api-key'])).toEqual([]);
  });

  it('keeps every dated model a server lists', async () => {
    keyed.models(['legal-2024', 'legal-2025']);

    const [vllm] = (await t.member().assistant.models({})).data;

    expect(vllm?.models.map((model) => model.id).toSorted()).toEqual(['legal-2024', 'legal-2025']);

    keyed.models(['qwen-32b']);
  });

  it('says so when a server lists no chat model and none is configured', async () => {
    keyed.models(['text-embedding-3']);

    const [vllm] = (await t.member().assistant.models({})).data;

    expect(vllm).toMatchObject({ models: [], error: 'Local vLLM returned no models.' });

    keyed.models(['qwen-32b']);
  });

  it('hides header values the server echoes back in its errors', async () => {
    const servers = parsed([
      ...config.assistant.customProviders,
      { id: 'gate', name: 'Gate', baseUrl: keyed.url, headers: { Authorization: 'Bearer hush42' } },
    ]);

    const before = config.assistant.customProviders;

    Object.assign(config.assistant, { customProviders: servers.data });

    try {
      const gate = (await t.member().assistant.models({})).data.find(
        (entry) => entry.provider === 'gate',
      );

      expect(keyed.headers.at(-1)?.authorization).toBe('Bearer hush42');
      expect(gate?.error).toContain('(401)');
      expect(gate?.error).toContain('Invalid key <key>');
      expect(gate?.error).not.toContain('hush42');
    } finally {
      Object.assign(config.assistant, { customProviders: before });
    }
  });

  it('runs a picked model without asking any server for its list first', async () => {
    const hanging = createServer(() => undefined).listen(0);

    await once(hanging, 'listening');

    const address = hanging.address();
    const port = address && typeof address === 'object' ? address.port : 0;
    const before = config.assistant.customProviders;

    const servers = parsed([
      ...before,
      { id: 'asleep', name: 'Asleep', baseUrl: `http://127.0.0.1:${port}/v1`, models: ['m'] },
    ]);

    Object.assign(config.assistant, { customProviders: servers.data });
    keyed.models([], 500);
    keyed.script(() => ({ text: 'Still here' }));

    const listings = keyed.headers.length - keyed.requests.length;
    const started = Date.now();

    try {
      const { view } = await chat(t.member(), {
        message: userMessage('Hi'),
        provider: 'vllm',
        model: 'qwen-32b',
      });

      expect(textOf(view)).toBe('Still here');
      expect(keyed.chats().at(-1)?.model).toBe('qwen-32b');
      expect(Date.now() - started).toBeLessThan(5000);
      expect(keyed.headers.length - keyed.requests.length).toBe(listings);
    } finally {
      Object.assign(config.assistant, { customProviders: before });
      keyed.models(['qwen-32b']);
      hanging.closeAllConnections();
      hanging.close();
    }
  });

  it('refuses a provider this server does not offer instead of running another', async () => {
    await expect(
      t.member().assistant.send({ message: userMessage('Hi'), provider: 'nowhere', model: 'x' }),
    ).rejects.toMatchObject({ status: 400, code: 'ASSISTANT_NO_CONNECTION' });
  });

  it('refuses an AI employee on a server with no model to run', async () => {
    const owner = t.owner();

    const employee = {
      name: 'No model',
      instructions: 'Greet people.',
      provider: 'vllm',
      access: { areas: {} },
    };

    await expect(owner.agents.create(employee)).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_INPUT',
    });

    const { id } = await owner.agents.create({ ...employee, model: 'qwen-32b' });

    await expect(owner.agents.update({ id, model: null })).rejects.toThrow(
      'Pick a Local vLLM model',
    );
    await expect(
      owner.agents.update({ id, provider: 'ollama', model: null }),
    ).resolves.toMatchObject({ provider: 'ollama', model: null });
  });

  it('runs an AI employee on a server model it is saved with', async () => {
    const owner = t.owner();

    const { id } = await owner.agents.create({
      name: 'Local helper',
      instructions: 'Greet people.',
      provider: 'vllm',
      model: 'qwen-32b',
      access: { areas: {} },
    });

    const [row] = await adminDb()
      .select({ provider: agents.provider, model: agents.model })
      .from(agents)
      .where(eq(agents.id, id));

    expect(row).toEqual({ provider: 'vllm', model: 'qwen-32b' });
    expect(await owner.agents.get({ id })).toMatchObject({
      runsOn: { provider: 'vllm', model: 'qwen-32b' },
    });

    keyed.script(() => ({ text: 'Hi from the helper' }));

    expect(await owner.agents.try({ id, text: 'Hi' })).toMatchObject({
      answer: 'Hi from the helper',
      model: 'qwen-32b',
    });

    await owner.agents.update({ id, provider: 'ollama', model: 'llama-5' });

    expect(await owner.agents.get({ id })).toMatchObject({
      runsOn: { provider: 'ollama', model: 'llama-5' },
    });

    keyless.script(() => ({ text: 'Hi from Ollama' }));

    expect(await owner.agents.try({ id, text: 'Hi', restart: true })).toMatchObject({
      answer: 'Hi from Ollama',
      model: 'llama-5',
    });
  });
});
