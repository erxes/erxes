import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { chat, textOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel } from './fakeModel';
import { useTwoOrgs } from './support';

const KEY = 'sk-erxes-ai-key-for-tests-0001';

const SERVED = ['erxes-ai', 'gemini-4-neon-high', 'pool-fast'];

const OWNERS = { 'erxes-ai': 'Erxes AI', 'pool-fast': 'Erxes Pool' };

describe('erxes AI on a self-hosted server, connected with an API key', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  const erxesTile = async () =>
    (await t.owner().integrations.list()).data.find((tile) => tile.key === 'erxes');

  beforeAll(async () => {
    model = await fakeModel(KEY);
    model.models(SERVED, 200, OWNERS);
    Object.assign(config.assistant.endpoints, { erxes: model.url });
  });

  afterAll(() => model.close());

  it('lists erxes AI under AI Provider with an API key to fill in, beside the other providers', async () => {
    const tiles = (await t.owner().integrations.list()).data.filter(
      (tile) => tile.category === 'ai',
    );

    expect(tiles.map((tile) => tile.key)).toEqual(
      expect.arrayContaining([
        'erxes',
        'openai',
        'anthropic',
        'openrouter',
        'trustedrouter',
        'kimi',
        'grok',
      ]),
    );
    expect(await erxesTile()).toMatchObject({
      name: 'erxes AI',
      keyed: true,
      fields: [{ key: 'apiKey', type: 'secret' }],
      status: { state: 'not-set-up', count: null },
    });
    expect((await t.member().assistant.providers({})).data).toEqual([]);
  });

  it('checks the key against the models list and keeps a refused one out', async () => {
    await expect(
      connectProvider(t.owner(), 'sk-not-this-one-0000', 'erxes', 'erxes AI (refused)'),
    ).rejects.toMatchObject({ status: 400, code: 'GATEWAY_REFUSED' });
    await expect(connectProvider(t.member(), KEY, 'erxes')).rejects.toMatchObject({
      status: 403,
      code: 'NOT_ALLOWED',
    });
  });

  it('runs the assistant on the connected key and lists models under their gateway names', async () => {
    const connected = await connectProvider(t.owner(), KEY, 'erxes', 'erxes AI');

    expect(connected).toMatchObject({ key: 'erxes', status: 'active' });
    expect(JSON.stringify(connected)).not.toContain(KEY);
    expect(await erxesTile()).toMatchObject({ status: { state: 'connected', count: 1 } });
    expect((await t.member().assistant.providers({})).data).toEqual([
      { provider: 'erxes', label: 'erxes AI' },
    ]);

    const groups = (await t.member().assistant.models({})).data.map((entry) => ({
      label: entry.label,
      models: entry.models.map(({ id }) => id),
    }));

    expect(groups).toEqual([
      { label: 'erxes AI', models: ['erxes-ai', 'gemini-4-neon-high'] },
      { label: 'Erxes Pool', models: ['pool-fast'] },
    ]);

    model.script(() => ({ text: 'Hello from your key' }));

    const { view } = await chat(t.member(), {
      message: userMessage('Hi'),
      provider: 'erxes',
      model: 'gemini-4-neon-high',
    });

    expect(textOf(view)).toBe('Hello from your key');
    expect(model.chats().at(-1)?.model).toBe('gemini-4-neon-high');
    expect(model.headers.at(-1)?.authorization).toBe(`Bearer ${KEY}`);
    expect((await t.other().assistant.providers({})).data).toEqual([]);
  });

  it('tells the admin to update the key when erxes AI refuses it', async () => {
    model.models(SERVED, 401);

    try {
      const [listed] = (await t.member().assistant.models({})).data;

      expect(listed).toMatchObject({ provider: 'erxes', models: [] });
      expect(listed?.error).toContain(
        'erxes AI rejected the connected API key (401). Update it in Settings › Integrations.',
      );
    } finally {
      model.models(SERVED, 200, OWNERS);
    }
  });
});
