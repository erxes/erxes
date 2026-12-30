import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { config } from '~/config';
import { chat, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps, systemOf } from './fakeModel';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0117';

describe('the assistant’s clock', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterEach(() => vi.useRealTimers());

  afterAll(() => model.close());

  it('does not send the instructions again when the minute changes during a reply', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });

    const steps = inSteps(
      { tool: 'searchApi', input: { query: 'customer tags' } },
      { text: 'Done.' },
    );

    model.script((request) => {
      vi.setSystemTime(Date.now() + 60_000);

      return steps(request);
    });

    await chat(t.owner(), { model: 'kimi-k3', message: userMessage('Which tags are there?') });

    const [first, second] = model.chats();

    expect(first && systemOf(first)).toContain('Current time: ');
    expect(second?.messages.at(-1)?.role).toBe('tool');
    expect(JSON.stringify(second)).not.toContain('Updated system prompt section');
  });
});
