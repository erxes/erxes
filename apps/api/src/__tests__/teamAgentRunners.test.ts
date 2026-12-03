import { BotNotification } from '@erxes/core-contract';
import { pluginInstallations, plugins } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { closeAgents } from '~/modules/agents/host';
import { adminDb, useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps, systemOf } from './fakeModel';
import { pluginApi } from './pluginApi';
import { settle } from './settle';
import { type CoreClient, useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0042';
const TEAMMATE = { key: 'teammate', name: 'Teammate', summary: 'Runs In Team agents' };
const READS = { areas: { contacts: 'read' as const } };
const CLERK_MODEL = 'kimi-k2.6';

const madeAgent = (api: CoreClient, name: string, inTeam = true) =>
  api.agents.create({ name, instructions: `You are ${name}.`, access: READS, inTeam });

const userIdOf = (agent: { userId: string | null }) => {
  if (!agent.userId) throw new Error('the agent has no team account');

  return agent.userId;
};

describe('plugins that run In Team agents', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let hr: Awaited<ReturnType<typeof pluginApi>>;

  const registerHr = async (runsTeamAgents: boolean) =>
    t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '1',
      scopes: ['agents:run'],
      api: { url: hr.url },
      agents: [TEAMMATE],
      runsTeamAgents,
      subscriptions: ['core.notification.created', 'core.plugin_agent.*'],
    });

  const mention = async (userId: string) => {
    const customer = await t.owner().customers.create({ firstName: 'Bold' });

    const asked = await t.owner().activities.addNote({
      targetType: 'customer',
      targetId: customer.id,
      body: 'can you look?',
      mentions: [userId],
    });

    await settle();

    const notes = await t.owner().activities.list({
      targetType: 'customer',
      targetId: customer.id,
      kind: 'notes',
    });

    return { asked, replies: notes.data.filter((entry) => entry.note?.replyTo === asked.id) };
  };

  const notified = (userId: string) =>
    hr.received.flatMap((event) =>
      event.type === 'core.notification.created' && event.payload.userId === userId
        ? [BotNotification.parse(event.payload)]
        : [],
    );

  beforeAll(async () => {
    model = await fakeModel(KEY);
    hr = await pluginApi(t.url(''), 'hr');
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await registerHr(false);
    await connectProvider(t.owner(), KEY);

    await adminDb()
      .insert(plugins)
      .values({
        name: 'sales',
        manifest: { title: 'Sales', version: '1', scopes: ['agents:run'], runsTeamAgents: true },
      });
    await adminDb()
      .insert(pluginInstallations)
      .values({ orgId: t.ids.org, plugin: 'sales', grantedScopes: [] });
  });

  afterAll(async () => {
    await closeAgents();
    await Promise.all([model.close(), hr.close()]);
  });

  it('keeps an In Team agent core’s own while no plugin that runs them is installed', async () => {
    const solo = await madeAgent(t.owner(), 'Solo');

    expect(solo).toMatchObject({ inTeam: true, runner: null });
    expect(await t.owner().users.get({ id: userIdOf(solo) })).toMatchObject({
      kind: 'agent',
      plugin: null,
    });
    expect((await t.owner().agents.get({ id: solo.id })).runners).toEqual([]);

    model.script(() => ({ text: 'Solo here.' }));

    const { asked, replies } = await mention(userIdOf(solo));

    expect(asked.note?.waiting).toBe(true);
    expect(replies.map((reply) => reply.actorId)).toEqual([solo.userId]);
    expect(notified(userIdOf(solo))).toEqual([]);
  });

  it("makes an In Team agent's account the runner's bot with its id, and leaves what it hears to the runner", async () => {
    const desk = await madeAgent(t.owner(), 'Desk');
    const ops = await madeAgent(t.owner(), 'Ops');

    await t.owner().agents.update({ id: ops.id, inTeam: false });
    await registerHr(true);

    expect(await t.owner().agents.get({ id: desk.id })).toMatchObject({
      userId: desk.userId,
      inTeam: true,
      runner: 'hr',
      runners: [{ plugin: 'hr', title: 'HR' }],
    });
    expect(await t.owner().users.get({ id: userIdOf(desk) })).toMatchObject({
      kind: 'bot',
      plugin: 'hr',
      status: 'active',
    });
    expect(await t.owner().agents.update({ id: ops.id, inTeam: true })).toMatchObject({
      userId: ops.userId,
      inTeam: true,
      runner: 'hr',
    });
    await expect(t.owner().agents.update({ id: ops.id, runner: 'sales' })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_INPUT',
    });

    const asked = model.chats().length;
    const { asked: note, replies } = await mention(userIdOf(desk));

    expect(note.note?.waiting).toBe(false);
    expect(replies).toEqual([]);
    expect(model.chats()).toHaveLength(asked);
    expect(notified(userIdOf(desk))).toMatchObject([
      { kind: 'core.note.mentioned', plugin: 'hr', noteId: note.id, noteBody: 'can you look?' },
    ]);

    await t.owner().plugins.uninstall({ name: 'hr' });
    expect(await t.owner().agents.get({ id: desk.id })).toMatchObject({
      userId: desk.userId,
      inTeam: true,
      runner: null,
    });

    await t.owner().plugins.install({ name: 'hr' });
    expect(await t.owner().agents.get({ id: desk.id })).toMatchObject({
      userId: desk.userId,
      inTeam: true,
      runner: 'hr',
    });
  });

  it("runs a made agent it runs with that agent's instructions, model and key, and no other", async () => {
    const clerk = await t.owner().agents.create({
      name: 'Clerk',
      instructions: 'You are Clerk, who counts customers.',
      provider: 'kimi',
      model: CLERK_MODEL,
      access: READS,
      inTeam: true,
    });

    const quiet = await madeAgent(t.owner(), 'Quiet', false);
    const elsewhere = await madeAgent(t.other(), 'Elsewhere');

    hr.answers.agentSetup = (request) => ({ audience: 'team', agentId: request.instance });
    model.script(
      inSteps({ tool: 'searchApi', input: { query: 'customers' } }, { text: 'Two customers.' }),
    );

    const ask = (instance: string) =>
      t.hr().agents.pluginAsk({
        key: 'teammate',
        instance,
        conversation: 'count',
        text: 'How many customers?',
      });

    expect(await ask(clerk.id)).toMatchObject({
      answer: 'Two customers.',
      model: CLERK_MODEL,
    });
    expect(model.chats().at(-1)?.model).toBe(CLERK_MODEL);
    expect(systemOf(model.chats().at(-1) ?? { model: '', messages: [] })).toContain(
      'You are Clerk, who counts customers.',
    );
    expect(model.lastToolResult()).toContain('customers.list');

    await expect(ask(quiet.id)).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
    await expect(ask(elsewhere.id)).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });

  it('lists the made agents the plugin runs, and only those', async () => {
    await adminDb()
      .update(pluginInstallations)
      .set({ grantedScopes: ['agents:run'] })
      .where(
        and(eq(pluginInstallations.orgId, t.ids.org), eq(pluginInstallations.plugin, 'sales')),
      );

    const rep = await t.owner().agents.create({
      name: 'Rep',
      instructions: 'You are Rep.',
      access: READS,
      inTeam: true,
      runner: 'sales',
    });

    expect(rep.runner).toBe('sales');

    const { data } = await t.hr().agents.pluginTeam();
    const own = (await t.owner().agents.list()).data.filter((agent) => agent.runner === 'hr');

    expect(data.map((agent) => agent.name).toSorted()).toEqual(['Clerk', 'Desk', 'Ops', 'Solo']);
    expect(new Set(data.map((agent) => agent.userId))).toEqual(
      new Set(own.map((agent) => agent.userId)),
    );
  });

  it("gives each agent it runs what the agent's key may do, and nothing of who made it", async () => {
    const writer = await t.owner().agents.create({
      name: 'Writer',
      instructions: 'You are Writer.',
      access: { areas: { contacts: 'write' }, pluginAccess: { sales: 'read' } },
      inTeam: true,
      runner: 'hr',
    });

    const { data } = await t.hr().agents.pluginTeam();
    const rulesOf = (id: string) => data.find((agent) => agent.id === id)?.keyRules;
    const clerk = data.find((agent) => agent.name === 'Clerk');

    expect(rulesOf(writer.id)).toEqual({
      areas: { contacts: 'write' },
      pluginAccess: { sales: 'read' },
      actions: {},
    });
    expect(clerk && rulesOf(clerk.id)).toEqual({
      areas: { contacts: 'read' },
      pluginAccess: {},
      actions: {},
    });
    expect(JSON.stringify(data)).not.toMatch(/memberName|memberEmail|secret|@/);
  });

  it("runs a made agent with its own instructions first, then the plugin's brief", async () => {
    const scout = await madeAgent(t.owner(), 'Scout');
    const brief = 'This run: list the customers added today.';

    hr.answers.agentSetup = (request) => ({
      audience: 'team',
      agentId: request.instance,
      instructions: brief,
    });
    model.script(() => ({ text: 'Listed.' }));

    expect(
      await t.hr().agents.pluginAsk({
        key: 'teammate',
        instance: scout.id,
        conversation: 'brief',
        text: 'Go.',
      }),
    ).toMatchObject({ answer: 'Listed.' });

    const system = systemOf(model.chats().at(-1) ?? { model: '', messages: [] });

    expect(system).toContain('You are Scout.');
    expect(system.indexOf(brief)).toBeGreaterThan(system.indexOf('You are Scout.'));

    hr.answers.agentSetup = (request) => ({
      audience: 'team',
      agentId: request.instance,
      instructions: brief,
      model: CLERK_MODEL,
    });

    await expect(
      t.hr().agents.pluginAsk({
        key: 'teammate',
        instance: scout.id,
        conversation: 'brief-model',
        text: 'Go.',
      }),
    ).rejects.toMatchObject({ status: 502, code: 'AGENT_RUN_FAILED' });
  });

  it('runs a made agent without API tools when the setup answer asks for none', async () => {
    const reader = await madeAgent(t.owner(), 'Reader');

    const offered = async (conversation: string, answer: { apiTools?: boolean } = {}) => {
      hr.answers.agentSetup = (request) => ({
        ...answer,
        audience: 'team',
        agentId: request.instance,
      });
      model.script(() => ({ text: 'Read.' }));

      await t.hr().agents.pluginAsk({
        key: 'teammate',
        instance: reader.id,
        conversation,
        text: 'Sum up this note.',
      });

      return (model.chats().at(-1)?.tools ?? []).map((tool) => tool.function.name);
    };

    expect(await offered('text-only', { apiTools: false })).toEqual(['show', 'handOff']);
    expect(await offered('with-key')).toEqual(expect.arrayContaining(['searchApi', 'callApi']));
  });
});
