import { assistantThreads, newId, users } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { closeAgents } from '~/modules/agents/host';
import { jsonOf } from '~/modules/apiTools/results';
import { READ_CONTACTS } from './apiKeySupport';
import { follow, textOf, userMessage, userPartsOf } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps, systemOf, userTextOf } from './fakeModel';
import { pluginApi } from './pluginApi';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0044';
const INSTRUCTIONS = 'You answer questions about one item for the team.';
const HELPER = { key: 'helper', name: 'Item helper', summary: 'Answers questions about an item' };

const listCustomers = inSteps(
  { tool: 'callApi', input: { procedure: 'customers.list', input: {} } },
  { text: 'Done.' },
);

describe("a plugin agent in a member's assistant chat", () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let hr: Awaited<ReturnType<typeof pluginApi>>;
  let keyId = '';

  const openFor = (forUserId: string, instance = 'item-1') =>
    t.hr().agents.pluginThread({ key: 'helper', instance, forUserId, title: 'Helper · Item 1' });

  const lastSetup = () => hr.agentSetups.at(-1);

  const threadIds = async () =>
    (await t.owner().assistant.threads({ limit: 100 })).data.map((thread) => thread.id);

  const start = () =>
    t.owner().assistant.send({
      plugin: 'hr',
      agentKey: 'helper',
      instance: 'item-9',
      message: userMessage('Hi'),
    });

  beforeAll(async () => {
    model = await fakeModel(KEY);
    hr = await pluginApi(t.url(''), 'hr');
    Object.assign(config.assistant.endpoints, { kimi: model.url });

    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '3.0.0',
      scopes: ['agents:run'],
      api: { url: hr.url },
      agents: [HELPER],
      subscriptions: ['core.plugin_agent.*'],
    });
    await connectProvider(t.owner(), KEY);

    keyId = (
      await t
        .owner()
        .apiKeys.create({ ...READ_CONTACTS, name: 'Helper', lifetimeDays: null, plugin: 'hr' })
    ).apiKey.id;

    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, audience: 'team' });
  });

  afterAll(async () => {
    await closeAgents();
    await Promise.all([model.close(), hr.close()]);
  });

  it('opens a chat in one member’s list, which nobody else reads', async () => {
    const { threadId } = await openFor(t.ids.member);

    expect((await t.member().assistant.threads({})).data).toEqual([
      expect.objectContaining({
        id: threadId,
        title: 'Helper · Item 1',
        plugin: 'hr',
        agentKey: 'helper',
        instance: 'item-1',
      }),
    ]);
    expect((await t.owner().assistant.threads({})).data).toEqual([]);
    await expect(t.owner().assistant.thread({ id: threadId })).rejects.toMatchObject({
      status: 404,
    });

    for (const forUserId of [t.ids.disabled, t.ids.otherOwner]) {
      await expect(openFor(forUserId)).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
    }

    await expect(
      t.hr().agents.pluginThread({ key: 'payroll', instance: 'x', forUserId: t.ids.member }),
    ).rejects.toMatchObject({ status: 404 });

    const noChat = await t
      .owner()
      .roles.create({ name: 'No chat', permissions: ['contacts.view'] });

    const quiet = newId();

    await adminDb().insert(users).values({
      id: quiet,
      orgId: t.ids.org,
      email: 'quiet@acme.mn',
      role: noChat.key,
      status: 'active',
    });
    await expect(openFor(quiet)).rejects.toMatchObject({
      status: 403,
      code: 'NOT_ALLOWED',
      data: { permission: 'assistant.chat' },
    });
  });

  it("runs the member's message on the plugin's agent, whose setup names the member", async () => {
    const { threadId } = await openFor(t.ids.member);

    model.script(() => ({ text: 'It has oak legs.' }));
    await t.member().assistant.send({ threadId, message: userMessage('What legs?') });

    const view = await follow(t.member(), threadId);

    expect(textOf(view)).toBe('It has oak legs.');
    expect(lastSetup()).toMatchObject({
      key: 'helper',
      instance: 'item-1',
      conversation: threadId,
      userId: t.ids.member,
      permissions: [],
    });
    expect(systemOf(model.chats().at(-1) ?? { model: '', messages: [] })).toContain(INSTRUCTIONS);
  });

  it("starts a chat with the plugin's agent from send's agent fields", async () => {
    model.script(() => ({ text: 'Hello.' }));

    const { threadId } = await t.member().assistant.send({
      plugin: 'hr',
      agentKey: 'helper',
      instance: 'item-2',
      message: userMessage('Hi'),
    });

    await follow(t.member(), threadId);

    const [row] = await adminDb()
      .select()
      .from(assistantThreads)
      .where(eq(assistantThreads.id, threadId));

    expect(row).toMatchObject({ userId: t.ids.member, plugin: 'hr', agentKey: 'helper' });
    expect(lastSetup()).toMatchObject({ conversation: threadId, userId: t.ids.member });

    await expect(
      t.member().assistant.send({
        plugin: 'hr',
        agentKey: 'payroll',
        instance: 'item-2',
        message: userMessage('Hi'),
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('lets the plugin speak in the chat, marked as the plugin’s, never as the member’s words', async () => {
    const { threadId } = await openFor(t.ids.member);
    const conversation = { key: 'helper', instance: 'item-1', conversation: threadId };

    model.script(() => ({ text: 'Answered.' }));
    await t.hr().agents.pluginAsk({
      ...conversation,
      text: 'Answer the note about legs on item 1.',
      shown: 'What legs does it have?',
    });

    const view = await follow(t.member(), threadId);

    expect(userPartsOf(view)).toEqual([]);
    expect(
      view.entries.flatMap((entry) => (entry.kind === 'assistant.plugin' ? [entry.data] : [])),
    ).toEqual([
      {
        postedBy: { plugin: 'hr' },
        parts: [{ type: 'text', text: 'What legs does it have?' }],
        sent: 'Answer the note about legs on item 1.',
      },
    ]);
    expect(userTextOf(model.chats().at(-1))).toContain('Answer the note about legs');

    await expect(
      t.hr().agents.pluginAsk({ ...conversation, text: 'Hi', forUserId: t.ids.owner }),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
    await expect(
      t.hr().agents.pluginAsk({
        key: 'helper',
        instance: 'item-1',
        conversation: 'not-a-thread',
        text: 'Hi',
        shown: 'Hi',
      }),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });

  it('acts for the member whose chat it is, and refuses a portal there', async () => {
    const role = await t
      .owner()
      .roles.create({ name: 'Chat, no contacts', permissions: ['assistant.chat'] });

    await adminDb().update(users).set({ role: role.key }).where(eq(users.id, t.ids.member));
    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, keyId, audience: 'team' });

    const { threadId } = await openFor(t.ids.member, 'item-3');

    model.script(listCustomers);
    await t.member().assistant.send({ threadId, message: userMessage('Our customers?') });
    await follow(t.member(), threadId);

    expect(jsonOf(model.lastToolResult() ?? '')).toMatchObject({
      code: 'NOT_ALLOWED',
      permission: 'contacts.view',
      lacking: 'member',
    });

    model.script(listCustomers);
    await t.hr().agents.pluginAsk({
      key: 'helper',
      instance: 'item-3',
      conversation: threadId,
      text: 'List our customers',
    });

    expect(jsonOf(model.lastToolResult() ?? '')).toMatchObject({
      code: 'NOT_ALLOWED',
      permission: 'contacts.view',
      lacking: 'member',
    });

    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, portalId: 'portal-123456789' });

    const portal = await openFor(t.ids.member, 'item-4');

    await expect(
      t.hr().agents.pluginAsk({
        key: 'helper',
        instance: 'item-4',
        conversation: portal.threadId,
        text: 'Hi',
      }),
    ).rejects.toMatchObject({ status: 502, code: 'AGENT_RUN_FAILED' });

    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, audience: 'team' });
  });

  it('shows the chat while the plugin is down, without its setup', async () => {
    const { threadId } = await openFor(t.ids.owner, 'item-5');

    model.script(() => ({ text: 'Kept answer.' }));
    await t.owner().assistant.send({ threadId, message: userMessage('Remember this') });
    await follow(t.owner(), threadId);
    await closeAgents();

    hr.answers.agentSetup = () => 500;

    expect(textOf(await follow(t.owner(), threadId, () => true))).toBe('Kept answer.');

    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, audience: 'team' });
  });

  it('tells a refusal from an outage, and leaves no chat when the first message fails', async () => {
    const before = await threadIds();

    hr.answers.agentSetup = () => 403;
    await expect(start()).rejects.toMatchObject({
      status: 403,
      code: 'AGENT_REFUSED',
      data: { plugin: 'hr' },
    });
    await expect(start()).rejects.toMatchObject({ code: 'AGENT_REFUSED' });

    hr.answers.agentSetup = () => 500;

    const down = await start().then(
      () => null,
      (error: unknown) => error,
    );

    expect(down).toMatchObject({
      status: 502,
      code: 'AGENT_RUN_FAILED',
      message: "hr's agent can't answer right now",
    });
    expect(await threadIds()).toEqual(before);

    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, audience: 'team' });
  });
});
