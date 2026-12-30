import { events } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { adminDb, useTestDatabase } from './db';
import { inSteps, lastToolResult } from './fakeModel';
import { type HrAssistant, hrAssistant } from './pluginRest';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0018';

const finishedEvent = async (key: string) => {
  const matching = async () =>
    (await adminDb().select().from(events).where(eq(events.type, 'core.agent.finished'))).filter(
      (event) => JSON.stringify(event.payload).includes(`"key":"${key}"`),
    );

  await expect.poll(async () => (await matching()).length, { timeout: 10_000 }).toBe(1);

  return (await matching())[0]?.payload;
};

describe('portal-only customer agents and show tool schema', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: HrAssistant['model'];
  let hr: HrAssistant['hr'];

  beforeAll(async () => {
    ({ model, hr } = await hrAssistant(t, KEY));
  });

  afterAll(() => Promise.all([model.close(), hr.close()]));

  it('searches and calls portal guest routes with keyId null and accepts product blocks without defaulted nullable fields', async () => {
    const portal = await t.owner().portals.create({ name: 'Steppe', origins: ['https://s.mn'] });

    await t.hr().portals.attach({ id: portal.id, recordId: 'steppe-1' });

    const { id } = await t
      .owner()
      .agents.create({ name: 'Steppe', instructions: '.', inTeam: true });

    const served = await t.owner().agents.update({ id, portalId: portal.id });

    await t.owner().apiKeys.remove({ id: served.keyId ?? '' });

    const before = hr.portalCalls.length;

    model.script(
      inSteps(
        { tool: 'searchApi', input: { query: 'products' } },
        { tool: 'callApi', input: { procedure: 'hr:portal:products.list' } },
        { tool: 'callApi', input: { procedure: 'customers.list' } },
        {
          tool: 'show',
          input: { blocks: [{ kind: 'product', title: 'Felt boots', price: '₮120,000' }] },
        },
        { text: 'Felt boots are available.' },
      ),
    );
    await t.hr().agents.submit({ id, key: 'steppe-chat', text: 'What products do you sell?' });

    const finished = await finishedEvent('steppe-chat');

    const resultAt = (index: number) =>
      lastToolResult(model.chats().at(index) ?? { model: '', messages: [] });

    expect(resultAt(-4)).toContain('hr:portal:products.list');
    expect(resultAt(-3)).toContain('Felt boots');
    expect(resultAt(-2)).toContain('"UNAUTHORIZED"');
    expect(resultAt(-1)).toContain('"shown":1');
    expect(finished).toMatchObject({
      answer: 'Felt boots are available.',
      blocks: [
        {
          kind: 'product',
          title: 'Felt boots',
          price: '₮120,000',
          imageUrl: null,
          url: null,
          text: null,
        },
      ],
    });
    expect(hr.portalCalls.slice(before)).toEqual([
      { procedure: 'products.list', portalToken: true, customerToken: false },
    ]);

    const showSchema = JSON.stringify(
      model
        .chats()
        .at(-1)
        ?.tools?.find((tool) => tool.function.name === 'show')?.function.parameters ?? {},
    );

    expect(showSchema).not.toContain('"imageUrl","url","text"');
  });
});
