import { events, pluginInstallations, plugins } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { closeAgents } from '~/modules/agents/host';
import { recoverAgents } from '~/modules/agents/recovery';
import { READ_CONTACTS } from './apiKeySupport';
import { adminDb, useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps, systemOf, userTextOf } from './fakeModel';
import { pluginApi } from './pluginApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0042';
const INSTRUCTIONS = 'You answer questions about leave for the HR team.';
const HELPER = { key: 'helper', name: 'Leave helper', summary: 'Answers questions about leave' };

/** The plugin agent run events of one conversation, by type. */
const runEvents = async (type: string, conversation: string) =>
  (await adminDb().select().from(events).where(eq(events.type, type)))
    .map((event) => event.payload)
    .filter((payload) => payload.conversation === conversation);

/** The conversation's `type` events, once there are `count`. */
const settledEvents = async (type: string, conversation: string, count = 1) => {
  await expect
    .poll(async () => (await runEvents(type, conversation)).length, { timeout: 15_000 })
    .toBe(count);

  return runEvents(type, conversation);
};

/** One conversation of the `helper` agent. */
const conversation = (name: string, instance = 'bot-1') => ({
  key: 'helper',
  instance,
  conversation: name,
});

/** The model looks for the customer calls, then answers. */
const searchCustomers = () =>
  inSteps({ tool: 'searchApi', input: { query: 'customers' } }, { text: 'Done.' });

/** What a refused call threw: its status, code and message. */
const refusal = async (call: Promise<unknown>) => {
  const error = await call.then(
    () => null,
    (thrown: unknown) => thrown,
  );

  return z.object({ status: z.number(), code: z.string(), message: z.string() }).parse(error);
};

describe("plugins' own agents", () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let hr: Awaited<ReturnType<typeof pluginApi>>;
  let sales: Awaited<ReturnType<typeof pluginApi>>;

  const keyFor = async (plugin?: string) =>
    (
      await t.owner().apiKeys.create({
        ...READ_CONTACTS,
        name: 'Helper',
        lifetimeDays: null,
        ...(plugin ? { plugin } : {}),
      })
    ).apiKey.id;

  /** The finished answers of two messages, the second sent while the first one's run works. */
  const answersTo = async (name: string, whenBusy?: 'steer') => {
    let asked = 0;

    model.script((request) => {
      asked += 1;

      if (asked === 1) return { tool: 'searchApi', input: { query: 'leave' }, delayMs: 500 };

      return {
        text:
          userTextOf(request) === 'And Dorj?'
            ? 'Bat has 12 days and Dorj has 3.'
            : 'Bat has 12 days.',
      };
    });
    await t.hr().agents.pluginSubmit({ ...conversation(name), text: 'Leave for Bat?' });
    await expect.poll(() => asked).toBe(1);
    await t.hr().agents.pluginSubmit({
      ...conversation(name),
      text: 'And Dorj?',
      ...(whenBusy ? { whenBusy } : {}),
    });
    await expect
      .poll(
        async () =>
          (await t.hr().agents.pluginRuns(conversation(name))).data.map((run) => run.status),
        { timeout: 15_000 },
      )
      .toEqual(['done', 'done']);

    return (await settledEvents('core.plugin_agent.finished', name, whenBusy === 'steer' ? 1 : 2))
      .map((event) => String(event.answer))
      .toSorted();
  };

  beforeAll(async () => {
    model = await fakeModel(KEY);
    hr = await pluginApi(t.url(''), 'hr');
    sales = await pluginApi(t.url(''), 'sales');
    Object.assign(config.assistant.endpoints, { kimi: model.url });

    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '3.0.0',
      scopes: ['agents:run'],
      api: { url: hr.url },
      agents: [HELPER],
      subscriptions: ['core.plugin_agent.*'],
    });

    const salesManifest = {
      title: 'Sales',
      version: '1.0.0',
      scopes: ['agents:run'],
      api: { url: sales.url },
      agents: [HELPER],
      subscriptions: ['core.plugin_agent.*', 'core.agent.*'],
    };

    await adminDb().insert(plugins).values({ name: 'sales', manifest: salesManifest });
    await adminDb()
      .insert(pluginInstallations)
      .values({ orgId: t.ids.org, plugin: 'sales', grantedScopes: ['agents:run'] });
    await connectProvider(t.owner(), KEY);
    await connectProvider(t.other(), KEY);
  });

  afterAll(async () => {
    await closeAgents();
    await Promise.all([model.close(), hr.close(), sales.close()]);
  });

  it('runs with the setup the plugin answers, and only that plugin hears the answer', async () => {
    const keyId = await keyFor('hr');

    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, keyId });
    model.script(
      inSteps({ tool: 'searchApi', input: { query: 'customers' } }, { text: 'Bat has 12 days.' }),
    );

    await t.hr().agents.pluginSubmit({ ...conversation('chat-1'), text: 'Leave for Bat?' });

    expect(await settledEvents('core.plugin_agent.finished', 'chat-1')).toEqual([
      {
        plugin: 'hr',
        ...conversation('chat-1'),
        answer: 'Bat has 12 days.',
        blocks: [],
        usage: null,
      },
    ]);
    expect(hr.agentSetups).toEqual([
      {
        orgId: t.ids.org,
        ...conversation('chat-1'),
        userId: null,
        path: '/agents/helper/setup',
      },
    ]);
    expect(systemOf(model.chats().at(-1) ?? { model: '', messages: [] })).toContain(INSTRUCTIONS);
    expect(model.lastToolResult()).toContain('customers.list');

    await settle();
    expect(
      hr.received.flatMap((event) =>
        event.type === 'core.plugin_agent.finished' ? [event.payload.conversation] : [],
      ),
    ).toEqual(['chat-1']);
    expect(sales.received).toEqual([]);

    model.script(() => ({ text: 'Bat has 11 days now.' }));
    expect(
      await t.hr().agents.pluginAsk({ ...conversation('chat-1'), text: 'And now?' }),
    ).toMatchObject({ answer: 'Bat has 11 days now.', model: 'kimi-k3', handedOff: null });
    expect(
      (await t.hr().agents.pluginRuns(conversation('chat-1'))).data.map((run) => run.text),
    ).toEqual(['And now?', 'Leave for Bat?']);

    await t.hr().agents.pluginRestart(conversation('chat-1'));
    expect((await t.hr().agents.pluginRuns(conversation('chat-1'))).data).toEqual([]);
  });

  it('refuses an undeclared agent, a key that is not the plugin’s, and a plugin without approval', async () => {
    const ask = (name: string) => t.hr().agents.pluginAsk({ ...conversation(name), text: 'Hello' });

    await expect(
      t.hr().agents.pluginAsk({ ...conversation('x'), key: 'payroll', text: 'Hello' }),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });

    const { agents } = t.hr();
    const nobody = { status: 404, code: 'NOT_FOUND' };

    await expect(
      agents.pluginApprovals({ ...conversation('x'), key: 'payroll' }),
    ).rejects.toMatchObject(nobody);
    await expect(
      agents.pluginActions({ key: 'payroll', portalId: 'portal-1' }),
    ).rejects.toMatchObject(nobody);

    const personal = await keyFor();

    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, keyId: personal });
    await expect(ask('person-key')).rejects.toMatchObject({ status: 403, code: 'KEY_NOT_ALLOWED' });

    const salesKey = await keyFor('sales');

    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, keyId: salesKey });
    await expect(ask('sales-key')).rejects.toMatchObject({ status: 403, code: 'KEY_NOT_ALLOWED' });

    hr.answers.agentSetup = () => 500;

    const down = await refusal(ask('down'));

    expect(down).toMatchObject({ status: 502, code: 'AGENT_RUN_FAILED' });
    expect(down.message).toContain('hr answered 500');

    hr.answers.agentSetup = () => ({ instructions: '' });

    const bad = await refusal(ask('bad'));

    expect(bad.code).toBe('AGENT_RUN_FAILED');
    expect(bad.message).toContain('instructions');

    const installation = and(
      eq(pluginInstallations.orgId, t.ids.org),
      eq(pluginInstallations.plugin, 'hr'),
    );

    await adminDb().update(pluginInstallations).set({ grantedScopes: [] }).where(installation);
    await expect(ask('no-scope')).rejects.toMatchObject({ status: 403, code: 'SCOPE_REQUIRED' });
    await adminDb()
      .update(pluginInstallations)
      .set({ grantedScopes: ['agents:run'] })
      .where(installation);

    await expect(
      t
        .owner()
        .apiKeys.create({ ...READ_CONTACTS, name: 'X', lifetimeDays: null, plugin: 'payroll' }),
    ).rejects.toMatchObject({ status: 404, code: 'PLUGIN_NOT_FOUND' });
  });

  it("lists a plugin's agents' keys under their plugin, and a revoked one stops its agent at once", async () => {
    const keyId = await keyFor('hr');

    const ids = async (client: ReturnType<typeof t.owner>) =>
      (await client.apiKeys.list()).data.map((key) => key.id);

    expect((await t.owner().apiKeys.list()).data.find((key) => key.id === keyId)).toMatchObject({
      name: 'Helper',
      plugin: 'hr',
      areas: { contacts: 'read' },
      expiresAt: null,
    });
    expect(await ids(t.member())).not.toContain(keyId);

    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, keyId });
    model.script(searchCustomers());
    await t.hr().agents.pluginAsk({ ...conversation('revoked'), text: 'Customers?' });
    expect(model.lastToolResult()).toContain('customers.list');

    await t.owner().apiKeys.remove({ id: keyId });
    expect(await ids(t.owner())).not.toContain(keyId);

    model.script(searchCustomers());
    await t.hr().agents.pluginAsk({ ...conversation('revoked'), text: 'And now?' });
    expect(model.lastToolResult()).not.toContain('customers.list');

    await expect(
      t.hr().agents.pluginAsk({ ...conversation('after-revoke'), text: 'Hello' }),
    ).rejects.toMatchObject({ status: 403, code: 'KEY_NOT_ALLOWED' });
  });

  it("keeps an organisation's conversations and keys from another's", async () => {
    const keyId = await keyFor('hr');

    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, keyId });
    model.script(() => ({ text: 'Twelve days.' }));
    await t.hr().agents.pluginAsk({ ...conversation('shared', 'bot-9'), text: 'Leave?' });

    const globex = t.hr(t.ids.otherOrg);

    expect((await globex.agents.pluginRuns(conversation('shared', 'bot-9'))).data).toEqual([]);
    await expect(
      globex.agents.pluginAsk({ ...conversation('shared', 'bot-9'), text: 'Leave?' }),
    ).rejects.toMatchObject({ code: 'KEY_NOT_ALLOWED' });
    expect(hr.agentSetups.at(-1)).toMatchObject({ orgId: t.ids.otherOrg, instance: 'bot-9' });
    expect((await t.hr().agents.pluginRuns(conversation('shared', 'bot-9'))).data).toHaveLength(1);
  });

  it('answers a steered message in the run that is working, and a follow-up in a run of its own', async () => {
    const keyId = await keyFor('hr');

    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, keyId });

    expect(await answersTo('steered', 'steer')).toEqual(['Bat has 12 days and Dorj has 3.']);
    expect(await answersTo('followed')).toEqual([
      'Bat has 12 days and Dorj has 3.',
      'Bat has 12 days.',
    ]);
  });

  it('tells the plugin the tokens a run used', async () => {
    const keyId = await keyFor('hr');

    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, keyId });
    model.script(
      inSteps(
        {
          tool: 'searchApi',
          input: { query: 'customers' },
          tokens: { prompt: 900, completion: 20 },
        },
        { text: 'Bat has 12 days.', tokens: { prompt: 1100, completion: 8 } },
      ),
    );

    await t.hr().agents.pluginSubmit({ ...conversation('tokens'), text: 'Leave for Bat?' });

    expect(await settledEvents('core.plugin_agent.finished', 'tokens')).toEqual([
      {
        plugin: 'hr',
        ...conversation('tokens'),
        answer: 'Bat has 12 days.',
        blocks: [],
        usage: { inputTokens: 2000, outputTokens: 28 },
      },
    ]);
  });

  it('resumes a run cut off mid-answer, asking the plugin for its setup again', async () => {
    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS });

    let asked = 0;

    model.script(() => {
      asked += 1;

      return asked === 1
        ? { text: 'This answer is cut off before it ends.', delayMs: 300 }
        : { text: 'Twelve days.' };
    });

    await t.hr().agents.pluginSubmit({ ...conversation('cut'), text: 'Leave?' });
    await expect.poll(() => asked).toBe(1);

    // The server shuts down mid-answer: the run is left unfinished in its storage.
    await closeAgents();

    expect(await recoverAgents()).toContain(`plugin.hr.helper:${t.ids.org}:bot-1:cut`);
    expect(await settledEvents('core.plugin_agent.finished', 'cut')).toEqual([
      expect.objectContaining({ answer: 'Twelve days.' }),
    ]);
    expect(hr.agentSetups.filter((setup) => setup.conversation === 'cut')).toHaveLength(2);
  });
});
