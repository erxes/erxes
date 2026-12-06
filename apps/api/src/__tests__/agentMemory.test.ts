import { agentMemories, events } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { chat, userMessage } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import { type ChatRequest, inSteps, systemOf } from './fakeModel';
import { type HrAssistant, hrAssistant } from './pluginRest';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0041';

const toolsOf = (request: ChatRequest | undefined) =>
  (request?.tools ?? []).map((tool) => tool.function.name);

const finished = async (key: string) => {
  const of = async () =>
    (await adminDb().select().from(events).where(eq(events.type, 'core.agent.finished'))).filter(
      (event) => JSON.stringify(event.payload).includes(`"key":"${key}"`),
    );

  await expect.poll(async () => (await of()).length, { timeout: 10_000 }).toBe(1);
};

describe('agent memory', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: HrAssistant['model'];
  let hr: HrAssistant['hr'];

  const ask = (text: string) => chat(t.owner(), { model: 'kimi-k3', message: userMessage(text) });

  beforeAll(async () => {
    ({ model, hr } = await hrAssistant(t, KEY));
  });

  afterAll(() => Promise.all([model.close(), hr.close()]));

  it('remembers on its own, replaces by key, forgets, and shows it in the next turn', async () => {
    model.script(
      inSteps(
        { tool: 'remember', input: { key: 'reply-language', content: 'Reply in English' } },
        { tool: 'remember', input: { key: 'reply-language', content: 'Reply in Mongolian' } },
        { tool: 'remember', input: { key: 'currency', content: 'Quote prices in MNT' } },
        { text: 'Noted.' },
      ),
    );

    await ask('Always answer me in Mongolian, prices in MNT');

    const { data, enabled } = await t.owner().assistant.memories();

    expect(enabled).toBe(true);
    expect(data.map(({ key, content, source }) => ({ key, content, source }))).toEqual(
      expect.arrayContaining([
        { key: 'reply-language', content: 'Reply in Mongolian', source: 'agent' },
        { key: 'currency', content: 'Quote prices in MNT', source: 'agent' },
      ]),
    );
    expect(data).toHaveLength(2);

    model.script(inSteps({ tool: 'forget', input: { key: 'currency' } }, { text: 'Forgotten.' }));
    await ask('Forget the currency rule');

    const [question] = model.chats().slice(-2);

    expect(question ? systemOf(question) : '').toContain('reply-language: Reply in Mongolian');
    expect((await t.owner().assistant.memories()).data.map((row) => row.key)).toEqual([
      'reply-language',
    ]);

    model.script(() => ({ text: 'Hi' }));
    await ask('Hello');
    expect(systemOf(model.chats().at(-1) ?? { model: '', messages: [] })).not.toContain(
      'Quote prices in MNT',
    );
  });

  it('refuses to remember a secret', async () => {
    model.script(
      inSteps(
        {
          tool: 'remember',
          input: { key: 'openai', content: 'The key is sk-proj-a1B2c3D4e5F6g7H8i9J0kLmN' },
        },
        { text: 'I will not keep that.' },
      ),
    );

    await ask('Remember my OpenAI key sk-proj-a1B2c3D4e5F6g7H8i9J0kLmN');

    expect(model.lastToolResult()).toContain('"INVALID_INPUT"');
    expect((await t.owner().assistant.memories()).data.map((row) => row.key)).not.toContain(
      'openai',
    );
  });

  it('turned off, has no memory tools and no memory in its instructions', async () => {
    await t.owner().assistant.setMemory({ enabled: false });
    model.script(() => ({ text: 'Hi' }));
    await ask('Hello again');

    const last = model.chats().at(-1);

    expect(toolsOf(last)).not.toContain('remember');
    expect(toolsOf(last)).not.toContain('forget');
    expect(last ? systemOf(last) : '').not.toContain('reply-language');
    expect(await t.owner().assistant.memories()).toMatchObject({ enabled: false });
    await t.owner().assistant.setMemory({ enabled: true });
  });

  it("keeps each customer's facts to their conversations and leaves general memory alone", async () => {
    const agent = await t.owner().agents.create({
      name: 'Shop helper',
      instructions: 'You help shoppers.',
      access: { areas: {} },
    });

    const ann = await t.owner().customers.create({ firstName: 'Ann' });
    const bat = await t.owner().customers.create({ firstName: 'Bat' });

    model.script(
      inSteps(
        { tool: 'remember', input: { key: 'size', content: 'Wears size M' } },
        { text: 'Ok' },
      ),
    );
    await t.owner().agents.try({ id: agent.id, text: 'Shoppers usually wear M' });

    model.script(
      inSteps(
        { tool: 'remember', input: { key: 'size', content: 'Wears size XL' } },
        { text: 'Ok' },
      ),
    );
    await t.hr().agents.submit({ id: agent.id, key: 'ann-1', customerId: ann.id, text: 'I am XL' });
    await finished('ann-1');

    model.script(() => ({ text: 'Hi Bat' }));
    await t.hr().agents.submit({ id: agent.id, key: 'bat-1', customerId: bat.id, text: 'Hi' });
    await finished('bat-1');

    const batPrompt = systemOf(model.chats().at(-1) ?? { model: '', messages: [] });

    expect(batPrompt).toContain('Wears size M');
    expect(batPrompt).not.toContain('Wears size XL');

    model.script(() => ({ text: 'Hi guest' }));
    await t.hr().agents.submit({ id: agent.id, key: 'guest-1', text: 'Hi' });
    await finished('guest-1');

    const guest = model.chats().at(-1);

    expect(toolsOf(guest)).not.toContain('remember');
    expect(guest ? systemOf(guest) : '').toContain('Wears size M');

    const { data } = await t.owner().agents.memories({ id: agent.id });

    expect(data.map(({ key, content, customerName }) => ({ key, content, customerName }))).toEqual(
      expect.arrayContaining([
        { key: 'size', content: 'Wears size M', customerName: null },
        { key: 'size', content: 'Wears size XL', customerName: 'Ann' },
      ]),
    );
    expect(data).toHaveLength(2);
  });

  it('an agent with memory off reads and writes none', async () => {
    const agent = await t.owner().agents.create({
      name: 'Forgetful',
      instructions: 'You help.',
      memory: false,
      access: { areas: {} },
    });

    await t.owner().agents.saveMemory({ id: agent.id, content: 'Open 9 to 6' });
    model.script(() => ({ text: 'Hi' }));
    await t.owner().agents.try({ id: agent.id, text: 'Hours?' });

    const last = model.chats().at(-1);

    expect(toolsOf(last)).not.toContain('remember');
    expect(last ? systemOf(last) : '').not.toContain('Open 9 to 6');
  });

  it('members manage an agent memory; the other organisation and members without manage are refused', async () => {
    const agent = await t.owner().agents.create({
      name: 'Desk',
      instructions: 'You help.',
      access: { areas: {} },
    });

    const ann = await t.owner().customers.create({ firstName: 'Ann', lastName: 'Lee' });

    const general = await t.owner().agents.saveMemory({ id: agent.id, content: 'Open 9 to 6' });

    const forAnn = await t
      .owner()
      .agents.saveMemory({ id: agent.id, content: 'Prefers email', customerId: ann.id });

    expect(general).toMatchObject({ key: 'open-9-to-6', source: 'member', customerId: null });
    expect(forAnn).toMatchObject({ customerId: ann.id, customerName: 'Ann Lee' });

    const edited = await t.owner().agents.saveMemory({
      id: agent.id,
      memoryId: general.id,
      key: 'hours',
      content: 'Open 10 to 6',
    });

    expect(edited).toMatchObject({ id: general.id, key: 'hours', content: 'Open 10 to 6' });

    await expect(t.other().agents.memories({ id: agent.id })).rejects.toMatchObject({
      status: 404,
    });
    await expect(t.member().agents.memories({ id: agent.id })).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      t.owner().agents.saveMemory({ id: agent.id, content: 'x', customerId: 'no-such-customer1' }),
    ).rejects.toMatchObject({ status: 404 });

    await t.owner().agents.removeMemory({ id: agent.id, memoryId: forAnn.id });
    expect((await t.owner().agents.memories({ id: agent.id })).data).toHaveLength(1);

    await t.owner().agents.clearMemories({ id: agent.id });
    expect((await t.owner().agents.memories({ id: agent.id })).data).toEqual([]);

    await t.owner().agents.saveMemory({ id: agent.id, content: 'Kept until deleted' });
    await t.owner().agents.remove({ id: agent.id });

    expect(
      await adminDb().select().from(agentMemories).where(eq(agentMemories.ownerId, agent.id)),
    ).toEqual([]);
  });

  it("keeps a member's assistant memories to them", async () => {
    const mine = await t.owner().assistant.saveMemory({ content: 'Weekly report on Monday' });

    expect((await t.other().assistant.memories()).data).toEqual([]);
    await expect(t.other().assistant.removeMemory({ id: mine.id })).rejects.toMatchObject({
      status: 404,
    });

    await t.owner().assistant.clearMemories();
    expect((await t.owner().assistant.memories()).data).toEqual([]);
  });
});
