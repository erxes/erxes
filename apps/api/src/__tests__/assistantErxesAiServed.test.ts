import { describe, expect, it } from 'vite-plus/test';
import { chat, textOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { useErxesGateway } from './erxesGateway';
import { useTwoOrgs } from './support';

describe('erxes AI on a gateway that serves its own models', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const gateway = useErxesGateway(t, ['gpt-6-luna']);

  it('keeps the built-in default while the gateway cannot list, and looks again on the next run', async () => {
    gateway().models(['gpt-6-luna'], 500);
    gateway().script(() => ({ text: 'Hello from the default' }));

    const first = await chat(t.member(), { message: userMessage('Hi') });

    expect(textOf(first.view)).toBe('Hello from the default');
    expect(gateway().chats().at(-1)?.model).toBe('anthropic/claude-sonnet-5.5');

    gateway().models(['text-embedding-4-large', 'gpt-6-luna']);
    gateway().script(() => ({ text: 'Hello from Luna' }));

    const second = await chat(t.member(), { message: userMessage('Hi again') });

    expect(textOf(second.view)).toBe('Hello from Luna');
    expect(gateway().chats().at(-1)?.model).toBe('gpt-6-luna');
  });

  it('runs on the model the gateway lists when it lacks the built-in default', async () => {
    gateway().script(() => ({ text: 'Hello from Luna' }));

    const { view } = await chat(t.member(), { message: userMessage('Hi') });

    expect(textOf(view)).toBe('Hello from Luna');
    expect(gateway().chats().at(-1)?.model).toBe('gpt-6-luna');

    const { id } = await t.owner().agents.create({
      name: 'Greeter',
      instructions: 'Greet people.',
      access: { areas: { products: 'read' } },
    });

    expect((await t.owner().agents.get({ id })).runsOn).toEqual({
      provider: 'erxes',
      model: 'gpt-6-luna',
    });
  });
});
