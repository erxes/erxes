import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { chat, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { type ChatRequest, systemOf } from './fakeModel';
import { type HrAssistant, hrAssistant } from './pluginRest';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0178';

const MEMORY_LINE = 'These facts were remembered from earlier conversations';

const toolsOf = (request: ChatRequest | undefined) =>
  (request?.tools ?? []).map((tool) => tool.function.name);

describe('turning memory on or off reaches open conversations', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: HrAssistant['model'];
  let hr: HrAssistant['hr'];

  const lastRequest = () => {
    const last = model.chats().at(-1);

    return { tools: toolsOf(last), system: last ? systemOf(last) : '' };
  };

  beforeAll(async () => {
    ({ model, hr } = await hrAssistant(t, KEY));
    model.script(() => ({ text: 'Ok' }));
  });

  afterAll(() => Promise.all([model.close(), hr.close()]));

  it("follows the member's switch in the same thread", async () => {
    const send = (threadId?: string) =>
      chat(t.owner(), {
        model: 'kimi-k3',
        message: userMessage('Hello'),
        ...(threadId ? { threadId } : {}),
      });

    const { threadId } = await send();

    expect(lastRequest().tools).toContain('remember');
    expect(lastRequest().system).toContain(MEMORY_LINE);

    await t.owner().assistant.setMemory({ enabled: false });
    await send(threadId);

    expect(lastRequest().tools).not.toContain('remember');
    expect(lastRequest().system).not.toContain(MEMORY_LINE);

    await t.owner().assistant.setMemory({ enabled: true });
    await send(threadId);

    expect(lastRequest().tools).toContain('remember');
    expect(lastRequest().system).toContain(MEMORY_LINE);
  });

  it("follows an agent's switch in its open conversation", async () => {
    const agent = await t.owner().agents.create({
      name: 'Switch',
      instructions: 'You help.',
      access: { areas: {} },
    });

    const ask = () => t.owner().agents.try({ id: agent.id, text: 'Hi' });

    await ask();
    expect(lastRequest().tools).toContain('remember');

    await t.owner().agents.update({ id: agent.id, memory: false });
    await ask();
    expect(lastRequest().tools).not.toContain('remember');
    expect(lastRequest().system).not.toContain(MEMORY_LINE);

    await t.owner().agents.update({ id: agent.id, memory: true });
    await ask();
    expect(lastRequest().tools).toContain('remember');
    expect(lastRequest().system).toContain(MEMORY_LINE);
  });
});
