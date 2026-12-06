import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { chat, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { type ChatRequest, systemOf, textOf } from './fakeModel';
import { type HrAssistant, hrAssistant } from './pluginRest';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0178';

const MEMORY_LINE = 'These facts were remembered from earlier conversations';

const REMOVED = 'Removed system prompt section "memory"';

const FACT = 'Reply in Japanese';

const toolsOf = (request: ChatRequest | undefined) =>
  (request?.tools ?? []).map((tool) => tool.function.name);

const lastSystemOf = (request: ChatRequest) =>
  textOf(request.messages.findLast((message) => message.role === 'system')?.content ?? '');

describe('turning memory on or off reaches open conversations', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: HrAssistant['model'];
  let hr: HrAssistant['hr'];

  const lastRequest = () => {
    const last = model.chats().at(-1);

    return {
      tools: toolsOf(last),
      system: last ? systemOf(last) : '',
      update: last ? lastSystemOf(last) : '',
    };
  };

  const expectOff = () => {
    const turn = lastRequest();

    expect(turn.tools).not.toContain('remember');
    expect(turn.tools).not.toContain('forget');
    expect(turn.update).toContain(REMOVED);
    expect(turn.system).not.toContain(FACT);
  };

  const expectOn = () => {
    const turn = lastRequest();

    expect(turn.tools).toContain('remember');
    expect(turn.update).toContain(FACT);
  };

  beforeAll(async () => {
    ({ model, hr } = await hrAssistant(t, KEY));
    model.script(() => ({ text: 'Ok' }));
  });

  beforeEach(async () => {
    await t.owner().assistant.clearMemories();
    await t.owner().assistant.setMemory({ enabled: true });
  });

  afterAll(() => Promise.all([model.close(), hr.close()]));

  const send = (threadId?: string) =>
    chat(t.owner(), {
      model: 'kimi-k3',
      message: userMessage('Hello'),
      ...(threadId ? { threadId } : {}),
    });

  const drain = async (events: AsyncIterator<unknown>): Promise<boolean> =>
    (await events.next()).done ? true : drain(events);

  it("follows the member's switch in the same thread", async () => {
    const { threadId } = await send();

    expect(lastRequest().tools).toContain('remember');
    expect(lastRequest().system).toContain(MEMORY_LINE);

    await t.owner().assistant.setMemory({ enabled: false });
    await t.owner().assistant.saveMemory({ content: FACT });
    await send(threadId);
    expectOff();

    await t.owner().assistant.setMemory({ enabled: true });
    await send(threadId);
    expectOn();
  });

  it('follows the switch while another tab watches the thread, and ends that watch', async () => {
    const { threadId } = await send();

    const watch = await t
      .owner()
      .assistant.watch({ id: threadId }, { signal: AbortSignal.timeout(15_000) });

    const events = watch[Symbol.asyncIterator]();

    await events.next();

    await t.owner().assistant.setMemory({ enabled: false });
    await t.owner().assistant.saveMemory({ content: FACT });
    await send(threadId);
    expectOff();
    await expect(drain(events)).resolves.toBe(true);

    await t.owner().assistant.setMemory({ enabled: true });
    await send(threadId);
    expectOn();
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
    await t.owner().agents.saveMemory({ id: agent.id, content: FACT });
    await ask();
    expectOff();

    await t.owner().agents.update({ id: agent.id, memory: true });
    await ask();
    expectOn();
  });
});
