import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { chat, resultsOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps, systemOf } from './fakeModel';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0042';

describe('what the assistant remembers beyond its instructions', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  const ask = (text: string) => chat(t.owner(), { model: 'kimi-k3', message: userMessage(text) });

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterAll(() => model.close());

  it('finds an older fact its instructions leave out', async () => {
    await t.owner().assistant.saveMemory({
      key: 'warehouse',
      content: 'The spare warehouse is in Darkhan',
    });

    for (let index = 0; index < 42; index++) {
      await t.owner().assistant.saveMemory({
        key: `habit-${index}`,
        content: `Weekly habit number ${index}`,
      });
    }

    model.script(
      inSteps(
        { tool: 'searchMemory', input: { query: 'Spare WAREHOUSE city' } },
        { text: 'Darkhan' },
      ),
    );

    const { view } = await ask('Where is our spare warehouse?');
    const system = systemOf(model.chats().at(-1) ?? { model: '', messages: [] });

    expect(system).not.toContain('Darkhan');
    expect(system).toContain('3 older facts are remembered too');
    expect(resultsOf(view, 'searchMemory')).toEqual([
      { ok: true, facts: [{ key: 'warehouse', content: 'The spare warehouse is in Darkhan' }] },
    ]);
  });

  it('tells what each change replaced, so a member can undo it', async () => {
    model.script(
      inSteps(
        { tool: 'remember', input: { key: 'currency', content: 'Prices in USD' } },
        { tool: 'remember', input: { key: 'currency', content: 'Prices in MNT' } },
        { tool: 'forget', input: { key: 'currency' } },
        { text: 'Done' },
      ),
    );

    const { view } = await ask('Prices in USD. No, MNT. No, never mind');

    expect([...resultsOf(view, 'remember'), ...resultsOf(view, 'forget')]).toMatchObject([
      { key: 'currency', content: 'Prices in USD', before: null },
      { key: 'currency', content: 'Prices in MNT', before: 'Prices in USD' },
      { id: null, key: 'currency', content: null, before: 'Prices in MNT' },
    ]);
  });
});
