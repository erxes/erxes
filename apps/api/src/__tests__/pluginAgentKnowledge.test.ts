import type { PluginAgentActions } from '@erxes/core-contract';
import { agentApprovals, newId, supportVisits, users } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { closeAgents } from '~/modules/agents/host';
import { READ_CONTACTS } from './apiKeySupport';
import { adminDb, useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps, type Reply, systemOf } from './fakeModel';
import { pluginApi } from './pluginApi';
import { pluginRest } from './pluginRest';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0117';
const INSTRUCTIONS = 'You answer customers of a shoe shop.';

const Passages = z.object({ passages: z.array(z.object({ text: z.string().length(4000) })) });

const REFUNDS = {
  title: 'Refunds',
  text: 'Send it back within 14 days and the money comes in 3.',
  url: 'https://help.example.mn/refunds',
};

const NOT_FOUND = { status: 404, code: 'NOT_FOUND' };

useTestDatabase();

const t = useTwoOrgs();
const agent = { key: 'helper', instance: 'shop' };
let model: Awaited<ReturnType<typeof fakeModel>>;

const ask = (conversation: string, text = 'Can I send my shoes back?') =>
  t.hr().agents.pluginAsk({ ...agent, conversation, text });

const customer = async () => (await t.owner().customers.create({ firstName: 'Nomin' })).id;

const decide = (id: string, decision: 'approve' | 'decline' = 'approve', userId = t.ids.member) =>
  t.hr().agents.pluginDecide({ id, decision, userId, resume: true });

const offered = () => (model.chats().at(-1)?.tools ?? []).map((tool) => tool.function.name);

const told = () => systemOf(model.chats().at(-1) ?? { model: '', messages: [] });

const searchThen = (query: string) =>
  model.script(inSteps({ tool: 'searchKnowledge', input: { query } }, { text: '14 days.' }));

/** The agent makes the call in the conversation; answers what it was told of it. */
const calls = async (conversation: string, call: Reply) => {
  model.script(inSteps(call, { text: 'Thank you.' }));
  await ask(conversation);

  return model.lastToolResult();
};

const approvals = async (conversation: string) =>
  (await t.hr().agents.pluginApprovals({ ...agent, conversation })).data;

const heard = () => JSON.stringify(model.chats().at(-1)?.messages ?? []);

const callOf = (route: string, input: Record<string, unknown> = {}) => ({
  tool: 'callApi',
  input: { procedure: `hr:portal:${route}`, input },
});

const refund = (total: number, currency = 'MNT') =>
  callOf('refunds.create', { order: 'A1', total, ...(currency && { currency }) });

beforeAll(async () => {
  model = await fakeModel(KEY);
  Object.assign(config.assistant.endpoints, { kimi: model.url });
  await connectProvider(t.owner(), KEY);
});

afterAll(async () => {
  await closeAgents();
  await model.close();
});

describe("a plugin agent's knowledge", () => {
  let hr: Awaited<ReturnType<typeof pluginApi>>;

  beforeAll(async () => {
    hr = await pluginApi(t.url(''), 'hr');
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '3.0.0',
      scopes: ['agents:run'],
      api: { url: hr.url },
      agents: [{ key: 'helper', name: 'Helper', summary: 'Answers customers' }],
    });
  });

  beforeEach(() => {
    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, knowledge: true });
  });

  afterAll(() => hr.close());

  it('answers from what the plugin finds for that agent', async () => {
    hr.answers.agentKnowledge = () => ({ data: [REFUNDS] });
    searchThen('refund');

    expect(await ask('found')).toMatchObject({ answer: '14 days.', handedOff: null });
    expect(hr.agentSearches).toEqual([
      { ...agent, orgId: t.ids.org, conversation: 'found', query: 'refund' },
    ]);
    expect(JSON.parse(model.lastToolResult())).toEqual({ passages: [REFUNDS] });
    expect(told()).toContain(INSTRUCTIONS);
    expect(told()).not.toContain('Answer from your instructions above: they are all you know');
    expect(offered()).not.toContain('callApi');
  });

  it('gives whole passages in a script that takes more than a byte a letter', async () => {
    const passage = { title: 'Буцаалт', text: 'ө'.repeat(4000), url: null };

    hr.answers.agentKnowledge = () => ({ data: Array.from({ length: 5 }, () => passage) });
    searchThen('буцаалт');
    await ask('long');

    expect(Passages.parse(JSON.parse(model.lastToolResult())).passages).toHaveLength(5);
  });

  it('tells the agent it could not look when the plugin fails, and the run goes on', async () => {
    hr.answers.agentKnowledge = () => 500;
    searchThen('refund');

    expect(await ask('down')).toMatchObject({ answer: '14 days.' });
    expect(JSON.parse(model.lastToolResult())).toMatchObject({
      ok: false,
      code: 'KNOWLEDGE_UNAVAILABLE',
    });
    expect(model.lastToolResult()).not.toContain('500');
  });

  it('searches next to the API when its key opens one, and not at all without knowledge', async () => {
    const { apiKey } = await t
      .owner()
      .apiKeys.create({ ...READ_CONTACTS, name: 'Helper', lifetimeDays: null, plugin: 'hr' });

    model.script(() => ({ text: 'Hello.' }));
    hr.answers.agentSetup = () => ({
      instructions: INSTRUCTIONS,
      knowledge: true,
      keyId: apiKey.id,
    });
    await ask('both', 'Hi');
    expect(offered()).toEqual(expect.arrayContaining(['callApi', 'searchKnowledge']));

    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS });
    await ask('none', 'Hi');
    expect(offered()).not.toContain('searchKnowledge');
  });

  it('shows a plugin that may run agents those people made and what they were taught, of its organisation only', async () => {
    const made = await t
      .owner()
      .agents.create({ name: 'Front desk', instructions: 'Greet people.', access: { areas: {} } });

    expect((await t.hr().agents.list()).data).toMatchObject([
      { id: made.id, name: 'Front desk', instructions: 'Greet people.', inTeam: false },
    ]);
    expect((await t.hr(t.ids.otherOrg).agents.list()).data).toEqual([]);

    const { id } = made;
    const tone = { name: 'tone', description: 'How to speak', instructions: 'Be warm.' };

    await t.owner().agents.saveSkill({ id, ...tone });
    await t.owner().agents.saveMemory({ id, content: 'The shop opens at ten.' });

    expect((await t.hr().agents.skills({ id })).own).toMatchObject([tone]);
    expect((await t.hr().agents.memories({ id })).data).toMatchObject([
      { content: 'The shop opens at ten.', customerId: null },
    ]);

    const elsewhere = t.hr(t.ids.otherOrg).agents;

    await expect(elsewhere.skills({ id })).rejects.toMatchObject(NOT_FOUND);
    await expect(elsewhere.memories({ id })).rejects.toMatchObject(NOT_FOUND);
  });
});

describe('what a plugin agent may do for a customer', () => {
  const REFUND = 'hr:portal:refunds.create';
  let hr: Awaited<ReturnType<typeof pluginRest>>;
  let portalId = '';

  const upTo = (limitAmount: number): z.input<typeof PluginAgentActions> => ({
    rules: [{ procedure: REFUND, action: 'allow', limitAmount, limitCurrency: 'MNT' }],
  });

  const answers = (customerId: string, actions: z.input<typeof PluginAgentActions>) => {
    hr.agentSetup.answer = { instructions: INSTRUCTIONS, portalId, customerId, actions };
  };

  /** A call that waits for a person, in a conversation of its own. */
  const asked = async (conversation: string, total = 70_000) => {
    answers(await customer(), upTo(50_000));
    expect(await calls(conversation, refund(total))).toContain('WAITING_FOR_APPROVAL');

    return z.tuple([z.looseObject({ id: z.string() })]).parse(await approvals(conversation))[0].id;
  };

  beforeAll(async () => {
    hr = await pluginRest(t.url(''));
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '3.0.0',
      scopes: ['agents:run', 'portals:write'],
      api: { url: hr.url, docs: [{ audience: 'portal', path: '/openapi/portal.json' }] },
      agents: [{ key: 'helper', name: 'Helper', summary: 'Answers customers' }],
    });
    portalId = (await t.owner().portals.create({ name: 'Shop', origins: ['https://shop.mn'] })).id;
    await t.hr().portals.attach({ id: portalId, recordId: 'shop-1' });
  });

  beforeEach(() => {
    hr.portalCalls.length = 0;
    hr.portal.status = 200;
  });

  afterAll(() => hr.close());

  it('acts itself under and at the limit, and asks above it, in another currency or without one', async () => {
    for (const [name, call, made] of [
      ['under', refund(49_999), true],
      ['at', refund(50_000), true],
      ['over', refund(50_001), false],
      ['dollars', refund(50, 'USD'), false],
      ['no-currency', refund(50, ''), false],
    ] as const) {
      const before = hr.portalCalls.length;

      answers(await customer(), upTo(50_000));
      await calls(name, call);
      expect(hr.portalCalls.length - before).toBe(made ? 1 : 0);
      expect(await approvals(name)).toHaveLength(made ? 0 : 1);
    }
  });

  it("counts a customer's calls of the day together, two at once and from before the limit too", async () => {
    const nomin = await customer();

    answers(nomin, { rules: [{ procedure: REFUND, action: 'allow' }] });
    await calls('before', refund(20_000));
    answers(nomin, upTo(50_000));
    model.script(inSteps(refund(30_000), { text: 'Thank you.' }));
    await Promise.all(['one', 'two'].map((conversation) => ask(conversation)));

    expect(hr.portalCalls).toHaveLength(2);
    expect([...(await approvals('one')), ...(await approvals('two'))]).toMatchObject([
      { procedure: REFUND, summary: 'Refund an order', amount: 30_000, currency: 'MNT' },
    ]);
  });

  it('asks where the owner set no rule, never does what they ruled out, and reads freely', async () => {
    answers(await customer(), upTo(50_000));
    expect(await calls('no-rule', callOf('refunds.cancel', { order: 'A1' }))).toContain(
      'WAITING_FOR_APPROVAL',
    );

    answers(await customer(), { rules: [{ procedure: REFUND, action: 'never' }] });
    expect(await calls('never', refund(1))).toContain('ACTION_OFF');
    expect(await approvals('never')).toEqual([]);
    expect(hr.portalCalls).toEqual([]);

    expect(await calls('reads', callOf('products.list'))).toContain('Felt boots');

    expect((await t.hr().agents.pluginActions({ key: 'helper', portalId })).data).toMatchObject([
      { procedure: REFUND, summary: 'Refund an order', hasAmount: true },
      { procedure: 'hr:portal:refunds.cancel', hasAmount: false },
    ]);
  });

  it('makes exactly the stored call, once, however often a member says yes', async () => {
    const id = await asked('twice');

    model.script(() => ({ text: 'It is on its way.' }));

    const both = await Promise.all([decide(id), decide(id)]);

    expect(both.filter((answer) => answer.decided)).toMatchObject([
      { status: 'done', decidedBy: t.ids.member, resumed: true },
    ]);
    expect(await decide(id, 'decline')).toMatchObject({ status: 'done', decided: false });
    expect(hr.portalCalls).toMatchObject([
      { input: { order: 'A1', total: 70_000, currency: 'MNT' }, customerToken: true },
    ]);
    await expect.poll(heard).toContain('a teammate said yes, and it is done');
  });

  it('never makes a call that was declined, ran out, or whose conversation changed', async () => {
    const declined = await asked('declined');

    model.script(() => ({ text: 'I am sorry.' }));
    expect(await decide(declined, 'decline')).toMatchObject({ status: 'declined', decided: true });
    await expect.poll(heard).toContain('a teammate said no');

    const late = await asked('late');

    await adminDb()
      .update(agentApprovals)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(agentApprovals.id, late));
    expect(await decide(late)).toMatchObject({ status: 'expired', decided: false });

    const takenOver = await asked('taken-over');

    hr.agentSetup.answer.actions = { otherwise: 'never' };
    expect(await decide(takenOver)).toMatchObject({ status: 'cancelled', decided: false });

    const refused = await asked('refused-now');

    hr.portal.setup = 403;
    expect(await decide(refused)).toMatchObject({ status: 'cancelled', decided: false });
    hr.portal.setup = 200;

    const moved = await asked('moved');

    answers(await customer(), upTo(50_000));
    expect(await decide(moved)).toMatchObject({ status: 'cancelled', decided: false });

    const afresh = await asked('afresh');

    await t.hr().agents.pluginRestart({ ...agent, conversation: 'afresh' });
    expect(await decide(afresh)).toMatchObject({ status: 'cancelled', decided: false });

    for (const id of [declined, late, takenOver, refused, moved, afresh]) await decide(id);

    expect(hr.portalCalls).toEqual([]);
  });

  it('never repeats a call that failed or ended without a clear answer', async () => {
    for (const [status, ended] of [
      [409, 'failed'],
      [500, 'unknown'],
    ] as const) {
      const id = await asked(ended);

      hr.portal.status = status;
      hr.portalCalls.length = 0;
      expect(await decide(id)).toMatchObject({ status: ended, decided: true });
      hr.portal.status = 200;
      expect(await decide(id)).toMatchObject({ status: ended, decided: false });
      expect(hr.portalCalls).toHaveLength(1);
    }
  });

  it("refuses erxes support, someone outside the team and another organisation's plugin", async () => {
    const id = await asked('refused');
    const support = eq(users.id, t.ids.member);
    const staff = { staffId: 's1', staffName: 'Bat Support', staffEmail: 's1@erxes.io' };
    const visit = { id: newId(), orgId: t.ids.org, userId: t.ids.member, reason: 'Fix the agent' };
    const endsAt = new Date(Date.now() + 60_000);

    await adminDb().update(users).set({ isSupport: true }).where(support);
    await adminDb()
      .insert(supportVisits)
      .values({ ...visit, ...staff, endsAt });
    await expect(decide(id)).rejects.toMatchObject({ status: 403, code: 'NOT_ALLOWED' });
    await adminDb().update(users).set({ isSupport: false }).where(support);
    await expect(decide(id, 'approve', t.ids.otherOwner)).rejects.toMatchObject(NOT_FOUND);

    const elsewhere = t.hr(t.ids.otherOrg).agents;
    const theirs = { id, decision: 'approve', userId: t.ids.otherOwner, resume: true } as const;

    await expect(elsewhere.pluginDecide(theirs)).rejects.toMatchObject(NOT_FOUND);

    const chat = { ...agent, conversation: 'refused' };

    expect((await elsewhere.pluginApprovals(chat)).data).toEqual([]);
    expect((await elsewhere.pluginActions({ key: 'helper', portalId })).data).toEqual([]);
    expect(await approvals('refused')).toMatchObject([{ status: 'waiting' }]);
    expect(hr.portalCalls).toEqual([]);
  });

  it('calls nothing and asks nobody in a test', async () => {
    answers(await customer(), { ...upTo(50_000), test: true });

    expect(await calls('try-1', refund(50_000))).toContain('TEST_ALLOW');
    expect(await calls('try-2', refund(50_001))).toContain('TEST_ASK');
    expect(await approvals('try-2')).toEqual([]);
    expect(hr.portalCalls).toEqual([]);
  });
});
