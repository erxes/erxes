import { applyImmutable } from '@earendil-works/chord/delta';
import type { ConversationView } from '@earendil-works/pi-durable';
import { assistantSettings } from '@erxes/core-db';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { customProviders } from '~/envFields';
import { redactIdentity } from '~/modules/assistant/locked';
import { sanitizeProviderMessage } from '~/modules/assistant/providers';
import { textOf, userMessage } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import { connectProvider, fakeModel } from './fakeModel';
import { fakeResponses } from './fakeResponses';
import { type CoreClient, useTwoOrgs } from './support';

const KEY = 'pool-key-for-locked-tests-0001';

const OWN_KEY = 'own-openai-key-for-locked-0001';

const LEAKS = [/gpt-6/i, /openai/i, /codex/i, /resp_secret/, /enc_sig/, /pool/i, /127\.0\.0\.1/];

const leaksIn = (value: unknown) => {
  const text = JSON.stringify(value);

  return LEAKS.filter((pattern) => pattern.test(text)).map(String);
};

const VENDOR_KEY = 'openai/0123456789abcdef01234567';

const locked = (baseUrl: string, changes: Record<string, unknown> = {}) =>
  customProviders.parse(
    JSON.stringify([
      {
        id: 'pool',
        name: 'Pool',
        baseUrl,
        apiKey: KEY,
        api: 'openai-responses',
        defaultModel: 'gpt-6-luna',
        modelLabel: 'Erxes AI',
        discoverModels: false,
        exclusive: true,
        ...changes,
      },
    ]),
  );

const Live = z.looseObject({ run: z.unknown().optional(), runFailure: z.unknown().optional() });

const settled = (view: ConversationView) => {
  const live = Live.safeParse(view.docs['pi.live']).data;

  return (
    live?.run === undefined &&
    view.entries.flatMap((entry) => entry.model ?? []).at(-1)?.role === 'assistant'
  );
};

const watched = async (api: CoreClient, threadId: string) => {
  const events: unknown[] = [];
  let view: ConversationView | undefined;

  for await (const event of await api.assistant.watch(
    { id: threadId },
    { signal: AbortSignal.timeout(8000) },
  )) {
    events.push(event);
    view = 'value' in event ? event.value : applyImmutable(view, event.ops);

    if (view && settled(view)) return { events, view };
  }

  throw new Error('The conversation did not settle');
};

describe('ASSISTANT_CUSTOM_PROVIDERS exclusive', () => {
  it.each([
    [
      'an exclusive provider without a model',
      [{ id: 'one', name: 'One', baseUrl: 'http://a.test', exclusive: true }],
      'set defaultModel or models',
    ],
    [
      'two exclusive providers',
      [
        { id: 'one', name: 'One', baseUrl: 'http://a.test', models: ['m'], exclusive: true },
        { id: 'two', name: 'Two', baseUrl: 'http://b.test', models: ['m'], exclusive: true },
      ],
      'only one provider may be exclusive',
    ],
  ])('refuses %s', (_, value, message) => {
    const result = customProviders.safeParse(JSON.stringify(value));

    expect(result.error?.issues.map((issue) => issue.message).join(' ')).toContain(message);
  });

  it('refuses modelLabel on a provider that is not exclusive', () => {
    const result = customProviders.safeParse(
      JSON.stringify([{ id: 'one', name: 'One', baseUrl: 'http://a.test', modelLabel: 'Mine' }]),
    );

    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: [0, 'modelLabel'],
        message: 'modelLabel: only used with exclusive: true',
      }),
    ]);
  });
});

describe('a server locked to one model', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let pool: Awaited<ReturnType<typeof fakeResponses>>;
  let own: Awaited<ReturnType<typeof fakeModel>>;

  beforeAll(async () => {
    pool = await fakeResponses(KEY);
    own = await fakeModel(OWN_KEY);
    Object.assign(config.assistant.endpoints, { openai: own.url });
    await connectProvider(t.owner(), OWN_KEY, 'openai');
    await t.owner().assistant.updateSettings({ defaultProvider: 'openai', defaultModel: 'gpt-x' });
    Object.assign(config.assistant, { customProviders: locked(pool.url) });
  });

  afterAll(async () => {
    Object.assign(config.assistant, { customProviders: [] });
    await pool.close();
    await own.close();
  });

  it('offers only Erxes AI, with its thinking levels and no model name, never listing models', async () => {
    const providers = await t.member().assistant.providers({});

    expect(providers).toEqual({
      data: [{ provider: 'erxes-ai', label: 'Erxes AI' }],
      locked: true,
    });

    const models = await t.member().assistant.models({});

    expect(models.data).toEqual([
      {
        provider: 'erxes-ai',
        label: 'Erxes AI',
        error: null,
        models: [
          {
            id: 'erxes-ai',
            family: '',
            recommended: true,
            name: 'Erxes AI',
            thinking: { kind: 'effort', levels: ['off', 'low', 'medium', 'high', 'xhigh', 'max'] },
          },
        ],
      },
    ]);
    expect(leaksIn([providers, models])).toEqual([]);
    expect(pool.listings).toEqual([]);
  });

  it('hides the saved default and refuses a new one, while code mode still saves', async () => {
    const owner = t.owner();
    const [row] = await adminDb().select().from(assistantSettings);

    expect(row).toMatchObject({ defaultProvider: 'openai', defaultModel: 'gpt-x' });
    expect(await owner.assistant.settings({})).toMatchObject({
      defaultProvider: null,
      defaultModel: null,
    });
    await expect(
      owner.assistant.updateSettings({ defaultProvider: 'erxes-ai', defaultModel: 'erxes-ai' }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_INPUT' });
    await expect(owner.assistant.updateSettings({ codeMode: true })).resolves.toMatchObject({
      codeMode: true,
    });
  });

  it('refuses a provider or model in a message', async () => {
    for (const asked of [{ provider: 'openai' }, { model: 'gpt-6-luna' }] as const) {
      await expect(
        t.member().assistant.send({ message: userMessage('Hi'), ...asked }),
      ).rejects.toMatchObject({ status: 400, code: 'INVALID_INPUT' });
    }
  });

  it('answers on the server model at the picked effort, and the watch names no model or vendor', async () => {
    pool.script(() => ({ text: 'Hello from Erxes', thinking: 'Weighing it up' }));

    const { threadId } = await t.member().assistant.send({
      message: userMessage('Who are you?'),
      thinkingLevel: 'medium',
    });

    const { events, view } = await watched(t.member(), threadId);

    expect(textOf(view)).toBe('Hello from Erxes');
    expect(pool.requests.at(-1)).toMatchObject({
      model: 'gpt-6-luna',
      reasoning: { effort: 'medium' },
    });
    const sent = JSON.stringify(pool.requests.at(-1));

    expect(sent).toContain('You are the Erxes personal assistant');
    expect(sent).toMatch(/Never call yourself Codex, ChatGPT, GPT, GPT-6 Luna, Claude/);
    expect(JSON.stringify(view)).toContain('Weighing it up');
    expect(leaksIn(events)).toEqual([]);
  });

  it("names neither the model nor the server in an upstream error's text", async () => {
    pool.script(() => ({
      status: 400,
      error: `Model gpt-6-luna is not served by OpenAI codex at ${pool.url} (Pool)`,
    }));

    const { threadId } = await t.member().assistant.send({ message: userMessage('Hi') });
    const events: unknown[] = [];
    let view: ConversationView | undefined;

    for await (const event of await t
      .member()
      .assistant.watch({ id: threadId }, { signal: AbortSignal.timeout(8000) })) {
      events.push(event);
      view = 'value' in event ? event.value : applyImmutable(view, event.ops);

      if (view && Live.safeParse(view.docs['pi.live']).data?.runFailure) break;
    }

    expect(JSON.stringify(view?.docs['pi.live'])).toContain('Erxes AI');
    expect(leaksIn(events)).toEqual([]);
  });

  it('refuses a model for an AI employee and runs it on Erxes AI, naming no model', async () => {
    const owner = t.owner();
    const employee = { name: 'Helper', instructions: 'Greet people.', access: { areas: {} } };

    await expect(owner.agents.create({ ...employee, provider: 'openai' })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_INPUT',
    });
    await expect(owner.agents.create({ ...employee, model: 'gpt-6-luna' })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_INPUT',
    });

    const { id } = await owner.agents.create(employee);

    await expect(owner.agents.update({ id, model: 'gpt-6-luna' })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_INPUT',
    });

    pool.script(() => ({ text: 'Hi from the helper' }));

    const answer = await owner.agents.try({ id, text: 'Hi' });

    expect(answer).toMatchObject({ answer: 'Hi from the helper', model: 'Erxes AI' });

    const shown = [
      answer,
      await owner.agents.get({ id }),
      await owner.agents.list(),
      await owner.agents.runs({ id }),
    ];

    expect(shown[1]).toMatchObject({
      provider: null,
      model: null,
      runsOn: { provider: 'erxes-ai', model: 'Erxes AI' },
    });
    expect(leaksIn(shown)).toEqual([]);
  });

  it('keeps AI providers out of what the assistant offers to connect', async () => {
    pool.script((request) =>
      pool.toolOutputOf(request) === null
        ? { tool: 'listConnectable', input: {} }
        : { text: 'Done.' },
    );

    const { threadId } = await t.owner().assistant.send({ message: userMessage('Connect?') });

    await watched(t.owner(), threadId);

    const listed = z
      .object({ integrations: z.array(z.object({ key: z.string(), category: z.string() })) })
      .parse(JSON.parse(pool.lastToolOutput()));

    expect(listed.integrations.length).toBeGreaterThan(0);
    expect(listed.integrations.filter((integration) => integration.category === 'ai')).toEqual([]);
  });

  it('tells a member who cannot chat that AI is locked', async () => {
    const roles = await t.owner().roles.list({});
    const permissions = roles.data.find((row) => row.key === 'member')?.permissions ?? [];

    await t.owner().roles.update({
      key: 'member',
      permissions: permissions.filter((action) => action !== 'assistant.chat'),
    });

    try {
      expect(await t.member().saas.plan({})).toMatchObject({ saas: false, aiLocked: true });
    } finally {
      await t.owner().roles.update({ key: 'member', permissions });
    }
  });

  it('keeps the transcript whole when the server is named like a field', async () => {
    Object.assign(config.assistant, { customProviders: locked(pool.url, { name: 'Model' }) });
    pool.script(() => ({ text: 'Still here' }));

    try {
      const { threadId } = await t.member().assistant.send({ message: userMessage('Hi') });
      const { view } = await watched(t.member(), threadId);

      expect(textOf(view)).toBe('Still here');
    } finally {
      Object.assign(config.assistant, { customProviders: locked(pool.url) });
    }
  });

  it('offers no thinking levels on a chat-completions server', async () => {
    Object.assign(config.assistant, {
      customProviders: locked(pool.url, { api: 'openai-completions' }),
    });

    try {
      const models = await t.member().assistant.models({});

      expect(models.data[0]?.models[0]?.thinking).toEqual({ kind: 'none', levels: [] });
    } finally {
      Object.assign(config.assistant, { customProviders: locked(pool.url) });
    }
  });

  it('masks a key that holds a vendor name and every server name in upstream text', () => {
    Object.assign(config.assistant, {
      customProviders: locked(pool.url, { apiKey: VENDOR_KEY, name: 'Erxes' }),
    });

    try {
      const said = sanitizeProviderMessage(
        `Key ${VENDOR_KEY} for pool was refused by OpenAI on Erxes and Erxes AI`,
        VENDOR_KEY,
      );

      expect(said).toBe('Key <key> for Erxes AI was refused by Erxes AI on Erxes AI and Erxes AI');
      expect(redactIdentity('Erxes AI runs on pool via Claude')).toBe(
        'Erxes AI runs on Erxes AI via Erxes AI',
      );
    } finally {
      Object.assign(config.assistant, { customProviders: locked(pool.url) });
    }
  });
});
