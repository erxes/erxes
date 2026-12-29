import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { chat, userMessage } from './assistantChat';
import { askThroughAutomation } from './automationAsk';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, lastToolResult, type Script, systemOf } from './fakeModel';
import { type CoreClient, useTwoOrgs } from './support';
import { giveEmployeeRole, teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0041';

const callThen =
  (procedure: string): Script =>
  (request) =>
    lastToolResult(request) === null
      ? { tool: 'callApi', input: { procedure, input: {} } }
      : { text: 'Done.' };

const agentsOf = async (api: CoreClient) => {
  const { data } = await api.users.list({ kind: 'agent', limit: 100 });

  return data;
};

const memberOf = async (api: CoreClient, id: string) =>
  (await agentsOf(api)).find((user) => user.id === id);

describe('an agent in the team', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterAll(() => model.close());

  it('joins only when an admin puts it there, and never signs in or becomes an owner', async () => {
    expect(await agentsOf(t.owner())).toEqual([]);
    expect(await agentsOf(t.other())).toEqual([]);

    const { id, userId } = await teamAgent(t.owner(), 'Scout');

    expect(await agentsOf(t.owner())).toMatchObject([
      { id: userId, fullName: 'Scout', canSignIn: false, status: 'active' },
    ]);
    expect(await agentsOf(t.other())).toEqual([]);

    await expect(
      t.owner().users.allowSignIn({ id: userId, email: 'scout@acme.mn' }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(t.owner().users.update({ id: userId, role: 'owner' })).rejects.toMatchObject({
      status: 403,
    });

    await t.owner().agents.update({ id, name: 'Scout Bot' });

    expect(await memberOf(t.owner(), userId)).toMatchObject({
      fullName: 'Scout Bot',
      status: 'active',
    });
    expect((await t.owner().agents.get({ id })).key).toBeNull();

    await expect(t.owner().agents.update({ id, inTeam: false })).resolves.toMatchObject({
      inTeam: false,
    });
    expect(await memberOf(t.owner(), userId)).toMatchObject({ status: 'disabled' });

    await t.owner().agents.update({ id, inTeam: true });

    expect(await memberOf(t.owner(), userId)).toMatchObject({ status: 'active' });

    await t.owner().agents.remove({ id });

    expect(await memberOf(t.owner(), userId)).toMatchObject({ status: 'disabled' });
  });

  it('runs an automation’s task in a chat of whoever turned it on, as the agent it names', async () => {
    model.script(() => ({ text: 'Nothing new.' }));

    await teamAgent(t.owner(), 'First');
    const second = await teamAgent(t.owner(), 'Second');

    const { run, steps } = await askThroughAutomation(
      t.owner(),
      second.userId,
      'Daily check',
      'Anything new?',
    );

    const { threadId } = z
      .object({ threadId: z.string() })
      .parse(steps.find((step) => step.stepId === 'ask')?.output);

    expect(run.status).toBe('succeeded');
    await expect(t.owner().assistant.thread({ id: threadId })).resolves.toMatchObject({
      actsAs: second.userId,
    });
  });

  it('reads customers with read-only Contacts, and is still kept from writing them', async () => {
    const agent = await teamAgent(t.owner(), 'Contacts viewer');
    await giveEmployeeRole(t.owner(), agent.userId, ['contacts.view']);

    await t.owner().dataFields.create({
      recordType: 'core.customer',
      key: 'plan',
      label: 'Plan',
      type: 'text',
    });
    await t.owner().customers.create({ firstName: 'Saraa', values: { plan: 'Gold' } });
    model.script((request) =>
      lastToolResult(request) === null
        ? { tool: 'callApi', input: { procedure: 'customers.list', input: { limit: 50 } } }
        : { text: 'Done.' },
    );
    await askThroughAutomation(t.owner(), agent.userId, 'Customers read', 'List customers');

    expect(model.lastToolResult()).toContain('"ok":true');

    model.script((request) =>
      lastToolResult(request) === null
        ? {
            tool: 'callApi',
            input: { procedure: 'customers.create', input: { firstName: 'Bold' } },
          }
        : { text: 'Done.' },
    );
    await askThroughAutomation(t.owner(), agent.userId, 'Customers write', 'Add a customer');

    expect(model.lastToolResult()).toContain('"ok":false');
    expect(model.lastToolResult()).toContain("The agent's access doesn't allow contacts.create");
  });

  it('uses the employee’s current role in both previews and assigned work', async () => {
    const agent = await teamAgent(t.owner(), 'Products only');
    await giveEmployeeRole(t.owner(), agent.userId, []);

    model.script(callThen('customers.list'));

    await askThroughAutomation(t.owner(), agent.userId, 'Customers check', 'List customers');

    expect(model.lastToolResult()).toContain("The agent's access doesn't allow contacts.view");
    await t.owner().agents.try({ id: agent.id, text: 'List customers' });
    expect(model.lastToolResult()).toContain('"lacking":"agent"');

    await t.owner().users.update({ id: agent.userId, role: 'member' });
    await t.owner().agents.try({ id: agent.id, text: 'List customers again' });
    expect(model.lastToolResult()).toContain('"ok":true');
  });

  it('can use an ordinary member route without any API key', async () => {
    const agent = await teamAgent(t.owner(), 'Contacts only');

    model.script(callThen('products.list'));

    await askThroughAutomation(t.owner(), agent.userId, 'Products check', 'List products');

    expect(model.lastToolResult()).toContain('"ok":true');
    expect(model.lastToolResult()).not.toContain('"lacking"');
  });

  it('says the member is missing what the employee’s role allows', async () => {
    const agent = await teamAgent(t.owner(), 'Contacts reader');

    const role = await t.owner().roles.create({
      name: 'Automations only',
      permissions: ['automations.view', 'automations.manage'],
    });

    await t.owner().users.update({ id: t.ids.member, role: role.key });
    model.script(callThen('customers.list'));

    await askThroughAutomation(t.member(), agent.userId, 'Customers by member', 'List customers');

    expect(model.lastToolResult()).toContain(
      "You don't have contacts.view, so the agent can't do it for you",
    );
  });

  it('stops working, in new tasks and in its chats, once it is turned off in Team', async () => {
    model.script(() => ({ text: 'Nothing new.' }));

    const agent = await teamAgent(t.owner(), 'Leaver');

    const { steps } = await askThroughAutomation(
      t.owner(),
      agent.userId,
      'Before',
      'Anything new?',
    );

    const { threadId } = z
      .object({ threadId: z.string() })
      .parse(steps.find((step) => step.stepId === 'ask')?.output);

    await t.owner().users.disable({ id: agent.userId });
    model.script(callThen('users.list'));

    await chat(t.owner(), {
      threadId,
      message: userMessage('Who is on the team?'),
      model: 'kimi-k3',
    });

    expect(model.lastToolResult()).toContain('no longer active');

    await expect(
      askThroughAutomation(t.owner(), agent.userId, 'After', 'Anything new?'),
    ).rejects.toMatchObject({ code: 'INVALID_AUTOMATION' });
  });

  it('keeps working when a legacy customer key is restricted and then revoked', async () => {
    const owner = t.owner();

    const legacy = await owner.agents.create({
      name: 'Legacy',
      instructions: 'Read contacts.',
      access: { areas: { products: 'read' } },
    });

    const { userId } = await owner.agents.update({ id: legacy.id, inTeam: true });

    if (!legacy.keyId || !userId) throw new Error('Missing customer key or employee');

    model.script(callThen('customers.list'));
    await askThroughAutomation(owner, userId, 'Before', 'List customers');
    expect(model.lastToolResult()).toContain('"ok":true');

    await owner.apiKeys.remove({ id: legacy.keyId });
    await askThroughAutomation(owner, userId, 'After', 'List customers');
    expect(model.lastToolResult()).toContain('"ok":true');
    expect(await owner.agents.get({ id: legacy.id })).toMatchObject({ key: null, userId });
  });

  it('runs on the model its agent names, not the organisation’s default', async () => {
    model.script(() => ({ text: 'On the night model.' }));

    const agent = await t.owner().agents.create({
      name: 'Night shift',
      instructions: 'You are Night shift.',
      inTeam: true,
      provider: 'kimi',
      model: 'kimi-k3.1-pro',
    });

    const before = model.chats().length;

    const { run } = await askThroughAutomation(
      t.owner(),
      agent.userId ?? '',
      'Night check',
      'Anything new?',
    );

    expect(run.status).toBe('succeeded');
    expect(
      new Set(
        model
          .chats()
          .slice(before)
          .map((request) => request.model),
      ),
    ).toEqual(new Set(['kimi-k3.1-pro']));
  });

  it('can be hired with just a name and learns what to do in chat', async () => {
    model.script(() => ({ text: 'Got it, I will remember that.' }));

    const agent = await t.owner().agents.create({
      name: 'Maya',
      inTeam: true,
    });

    expect(agent.instructions).toBe('');
    expect(agent.userId).toBeTruthy();

    const before = model.chats().length;

    await chat(t.owner(), {
      actsAs: agent.userId ?? '',
      message: userMessage('Always reply with bullet points.'),
      model: 'kimi-k3',
    });

    const request = model.chats().slice(before)[0];

    if (!request) throw new Error('Expected a chat request');

    const sent = systemOf(request);

    expect(sent).toContain('You are Maya');
    expect(sent).toContain('use remember');
    expect(sent).not.toContain('Your own instructions:');
  });
});
