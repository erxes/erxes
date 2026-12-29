import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { chat, textOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { useErxesGateway } from './erxesGateway';
import { useTwoOrgs } from './support';

describe('the erxes AI models a SaaS workspace can pick', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const served = useErxesGateway(t, []);

  let gateway: ReturnType<typeof served>;

  beforeAll(() => {
    gateway = served();
    gateway.models(
      ['erxes-ai', 'gemini-4-neon-high', 'gemini-4-neon-medium', 'pool-fast'],
      200,
      {
        'erxes-ai': 'erxes AI',
        'gemini-4-neon-high': 'erxes AI',
        'gemini-4-neon-medium': 'erxes AI',
        'pool-fast': 'Erxes Pool',
      },
      { 'erxes-ai': 'erxes AI' },
    );
  });

  it('lists every model the gateway exposes under its provider name, and runs the one picked', async () => {
    const groups = (await t.member().assistant.models({})).data.map((entry) => ({
      provider: entry.provider,
      label: entry.label,
      models: entry.models.map((model) => model.id),
    }));

    const named = (await t.member().assistant.models({})).data
      .flatMap((entry) => entry.models)
      .find((model) => model.id === 'erxes-ai');

    expect(groups).toEqual([
      {
        provider: 'erxes',
        label: 'erxes AI',
        models: ['erxes-ai', 'gemini-4-neon-high', 'gemini-4-neon-medium'],
      },
      { provider: 'erxes', label: 'Erxes Pool', models: ['pool-fast'] },
    ]);
    expect(named?.name).toBe('erxes AI');
    expect(named?.thinking).toEqual({ kind: 'none', levels: [] });

    gateway.script(() => ({ text: 'Neon here' }));

    const { view } = await chat(t.member(), {
      message: userMessage('Hi'),
      provider: 'erxes',
      model: 'gemini-4-neon-high',
    });

    expect(textOf(view)).toBe('Neon here');
    expect(gateway.chats().at(-1)?.model).toBe('gemini-4-neon-high');
  });
});
