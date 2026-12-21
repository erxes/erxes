import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { chat, resultsOf, textOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps, systemOf } from './fakeModel';
import { type CoreClient, useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0211';

const HANDOFF = { title: 'Count orders', task: 'Count the orders.' };

const COUNTER = { name: 'Order Counter', instructions: 'You count orders.' };

describe('a hand-off to an AI employee waits for the member', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let waiter: Awaited<ReturnType<typeof teamAgent>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    await connectProvider(t.other(), KEY);
    waiter = await teamAgent(t.owner(), 'Waiter');
  });

  afterAll(() => model.close());

  const delegate = async (api: CoreClient, input: Record<string, unknown>) => {
    model.script(
      inSteps({ tool: 'delegateTask', input: { ...HANDOFF, ...input } }, { text: 'Ok.' }),
    );

    const { view } = await chat(api, { message: userMessage('Have the orders counted') });

    return resultsOf(view, 'delegateTask')[0];
  };

  const names = async () => (await t.owner().agents.list()).data.map(({ name }) => name);

  it('answers what to confirm, and sends and hires nothing', async () => {
    expect(await delegate(t.member(), { agentId: waiter.id })).toMatchObject({
      ok: false,
      needsConfirmation: true,
      ...HANDOFF,
      employee: { id: waiter.id, name: 'Waiter' },
      threadId: null,
      willHire: false,
    });
    expect(await delegate(t.owner(), { newEmployee: COUNTER })).toMatchObject({
      ok: false,
      needsConfirmation: true,
      ...HANDOFF,
      employee: { name: 'Order Counter' },
      willHire: true,
    });
    expect(await names()).toEqual(['Waiter']);
    expect((await t.owner().assistant.threads({ scope: 'employee' })).data).toEqual([]);
  });

  it('prepares nothing the member may not send', async () => {
    expect(await delegate(t.member(), { newEmployee: COUNTER })).toMatchObject({
      ok: false,
      code: 'FORBIDDEN',
      permission: 'assistant.manage',
    });
    expect(
      await delegate(t.owner(), { agentId: waiter.id, threadId: 'nothread123456789' }),
    ).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(await delegate(t.other(), { agentId: waiter.id })).toMatchObject({
      ok: false,
      code: 'NOT_FOUND',
    });
  });

  it('hires the employee and sends the task once the member confirms', async () => {
    expect(await delegate(t.owner(), { newEmployee: COUNTER, confirmed: true })).toMatchObject({
      ok: true,
      employee: { name: 'Order Counter', created: true },
    });
    expect((await names()).toSorted((a, b) => a.localeCompare(b))).toEqual([
      'Order Counter',
      'Waiter',
    ]);
    expect((await t.owner().assistant.threads({ scope: 'employee' })).data).toMatchObject([
      { title: 'Count orders' },
    ]);
  });

  it('teaches the assistant a card that draws', async () => {
    const before = model.chats().length;

    model.script((request) => {
      const [card = ''] = systemOf(request)
        .split('<a2ui>')
        .filter((block) => block.includes('Send to Lead Reporter'))
        .map((block) => block.split('</a2ui>')[0]);

      return { text: `<a2ui>${card}</a2ui>` };
    });

    const { view } = await chat(t.owner(), { message: userMessage('Have the leads counted') });

    expect(model.chats().length - before).toBe(1);
    expect(textOf(view)).toContain('Button(Text("Send to Lead Reporter"), "primary"');
  });
});
