import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { closeAgents } from '~/modules/agents/host';
import { READ_CONTACTS } from './apiKeySupport';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps, systemOf } from './fakeModel';
import { pluginApi } from './pluginApi';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0117';
const INSTRUCTIONS = 'You answer customers of a shoe shop.';

const Passages = z.object({ passages: z.array(z.object({ text: z.string().length(4000) })) });

const REFUNDS = {
  title: 'Refunds',
  text: 'Send it back within 14 days and the money comes in 3.',
  url: 'https://help.example.mn/refunds',
};

describe("a plugin agent's knowledge", () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let hr: Awaited<ReturnType<typeof pluginApi>>;

  const ask = (conversation: string, text = 'Can I send my shoes back?') =>
    t.hr().agents.pluginAsk({ key: 'helper', instance: 'shop', conversation, text });

  const offered = () => (model.chats().at(-1)?.tools ?? []).map((tool) => tool.function.name);

  const told = () => systemOf(model.chats().at(-1) ?? { model: '', messages: [] });

  const searchThen = (query: string) =>
    model.script(inSteps({ tool: 'searchKnowledge', input: { query } }, { text: '14 days.' }));

  beforeAll(async () => {
    model = await fakeModel(KEY);
    hr = await pluginApi(t.url(''), 'hr');
    Object.assign(config.assistant.endpoints, { kimi: model.url });

    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '3.0.0',
      scopes: ['agents:run'],
      api: { url: hr.url },
      agents: [{ key: 'helper', name: 'Helper', summary: 'Answers customers' }],
    });
    await connectProvider(t.owner(), KEY);
  });

  beforeEach(() => {
    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, knowledge: true });
  });

  afterAll(async () => {
    await closeAgents();
    await Promise.all([model.close(), hr.close()]);
  });

  it('answers from what the plugin finds for that agent', async () => {
    hr.answers.agentKnowledge = () => ({ data: [REFUNDS] });
    searchThen('refund');

    expect(await ask('found')).toMatchObject({ answer: '14 days.', handedOff: null });
    expect(hr.agentSearches).toEqual([
      {
        orgId: t.ids.org,
        key: 'helper',
        instance: 'shop',
        conversation: 'found',
        query: 'refund',
      },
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

  it('adds signed search only to the employee conversation that requests it', async () => {
    const { id } = await t.owner().agents.create({
      name: 'Shoe shop',
      instructions: INSTRUCTIONS,
      access: { areas: {} },
    });

    const agents = t.hr().agents;
    const message = { id, key: 'returns', text: 'Can I return these?' };

    const done = async (key: string) => {
      await expect
        .poll(async () => (await agents.runs({ id, key })).data[0]?.runs[0]?.status, {
          timeout: 10_000,
        })
        .toBe('done');
    };

    await expect(agents.submit({ ...message, knowledge: 'unknown' })).rejects.toMatchObject({
      status: 404,
    });
    const shipping = { title: 'Shipping', text: 'Free on Fridays.', url: null };
    hr.answers.agentKnowledge = ({ conversation }) => ({
      data: [conversation === message.key ? REFUNDS : shipping],
    });
    searchThen('refund');
    await agents.submit({ ...message, knowledge: 'helper' });
    await done(message.key);
    expect(hr.agentSearches.at(-1)).toEqual({
      orgId: t.ids.org,
      key: 'helper',
      instance: id,
      conversation: message.key,
      query: 'refund',
    });
    expect(JSON.parse(model.lastToolResult())).toEqual({ passages: [REFUNDS] });
    expect(told()).toContain(INSTRUCTIONS);
    await expect(agents.submit(message)).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    searchThen('shipping');
    await agents.pluginAsk({
      key: 'helper',
      instance: id,
      conversation: 'copy',
      text: 'Shipping?',
    });
    expect(JSON.parse(model.lastToolResult())).toEqual({ passages: [shipping] });

    model.script(() => ({ text: 'Hello.' }));
    await agents.submit({ ...message, key: 'plain' });
    await done('plain');
    expect(offered()).not.toContain('searchKnowledge');
    await t.owner().agents.remove({ id });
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
    expect(await t.hr().agents.lookup({ id })).toEqual({ id, name: made.name });
    await expect(t.owner().agents.lookup({ id })).rejects.toMatchObject({ status: 403 });
    await expect(t.hr().agents.get({ id })).rejects.toMatchObject({ status: 403 });
    await expect(t.hr(t.ids.otherOrg).agents.lookup({ id })).rejects.toMatchObject({ status: 404 });
    const tone = { name: 'tone', description: 'How to speak', instructions: 'Be warm.' };

    await t.owner().agents.saveSkill({ id, ...tone });
    await t.owner().agents.saveMemory({ id, content: 'The shop opens at ten.' });

    expect((await t.hr().agents.skills({ id })).own).toMatchObject([tone]);
    expect((await t.hr().agents.memories({ id })).data).toMatchObject([
      { content: 'The shop opens at ten.', customerId: null },
    ]);

    const elsewhere = t.hr(t.ids.otherOrg).agents;

    await expect(elsewhere.skills({ id })).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
    await expect(elsewhere.memories({ id })).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
  });
});
