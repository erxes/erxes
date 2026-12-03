import { BotNotification } from '@erxes/core-contract';
import { users } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { closeAgents } from '~/modules/agents/host';
import { adminDb, useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps } from './fakeModel';
import { pluginRest } from './pluginRest';
import { settle } from './settle';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0045';

describe("a plugin agent calling its plugin's routes for a member", () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let hr: Awaited<ReturnType<typeof pluginRest>>;
  let keyId = '';

  const updated = (subjectId: string) =>
    hr.received
      .filter((event) => event.type === 'core.customer.updated' && event.subjectId === subjectId)
      .map(({ actorType, actorId, agentKeyId }) => ({ actorType, actorId, agentKeyId }));

  beforeAll(async () => {
    model = await fakeModel(KEY);
    hr = await pluginRest(t.url(''));
    Object.assign(config.assistant.endpoints, { kimi: model.url });

    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '3.0.0',
      scopes: ['agents:run', 'users:write', 'customers:read'],
      api: { url: hr.url, docs: [{ audience: 'member', path: '/openapi/member.json' }] },
      subscriptions: ['core.notification.created', 'core.customer.updated'],
      permissions: [{ action: 'hr.leave.view', label: 'View leave' }],
      agents: [{ key: 'helper', name: 'Leave helper', summary: 'Answers questions about leave' }],
    });
    await connectProvider(t.owner(), KEY);

    keyId = (
      await t.owner().apiKeys.create({
        kind: 'regular',
        areas: { products: 'write', contacts: 'write' },
        pluginAccess: { hr: 'read' },
        ownRecords: false,
        unitIds: [],
        tagIds: [],
        allowedIps: [],
        name: 'Leave helper',
        lifetimeDays: null,
        plugin: 'hr',
      })
    ).apiKey.id;

    const role = await t.owner().roles.create({
      name: 'Leave viewer',
      permissions: ['hr.leave.view', 'products.manage', 'contacts.view', 'contacts.edit'],
    });

    await adminDb().update(users).set({ role: role.key }).where(eq(users.id, t.ids.member));
    hr.agentSetup.answer = { instructions: 'You answer about leave.', keyId, audience: 'team' };
  });

  afterAll(async () => {
    await closeAgents();
    await Promise.all([model.close(), hr.close()]);
  });

  it('calls them as that member, never as the key’s maker, and names its key', async () => {
    model.script(
      inSteps(
        { tool: 'callApi', input: { procedure: 'hr:leave.balances', input: {} } },
        { text: 'You have 12 days.' },
      ),
    );

    const before = hr.calls.length;

    await t.hr().agents.pluginAsk({
      key: 'helper',
      instance: 'leave',
      conversation: 'mine',
      text: 'How many leave days do I have?',
      forUserId: t.ids.member,
    });

    expect(hr.calls.slice(before)).toEqual([
      {
        procedure: 'leave.balances',
        userId: t.ids.member,
        orgId: t.ids.org,
        input: {},
        agentKeyId: keyId,
      },
    ]);
  });

  it('audits a write it makes for a member as theirs, done by its key', async () => {
    model.script(
      inSteps(
        {
          tool: 'callApi',
          input: { procedure: 'products.create', input: { kind: 'goods', name: 'Desk lamp' } },
        },
        { text: 'Created.' },
      ),
    );

    await t.hr().agents.pluginAsk({
      key: 'helper',
      instance: 'products',
      conversation: 'lamp',
      text: 'Add a desk lamp',
      forUserId: t.ids.member,
    });

    const { data } = await t.owner().audit.list({ action: 'product.created' });

    expect(data).toEqual([
      expect.objectContaining({
        actorType: 'user',
        actorId: t.ids.member,
        targetLabel: 'Desk lamp',
        metadata: { agent: { keyId } },
        agentKeyId: keyId,
        agentKeyName: 'Leave helper',
      }),
    ]);
  });

  it("marks a member's timeline entry as done by an agent, with its key", async () => {
    const customer = await t.owner().customers.create({ firstName: 'Nomin' });

    model.script(
      inSteps(
        {
          tool: 'callApi',
          input: { procedure: 'customers.update', input: { id: customer.id, lastName: 'Bold' } },
        },
        { text: 'Updated.' },
      ),
    );

    await t.hr().agents.pluginAsk({
      key: 'helper',
      instance: 'contacts',
      conversation: 'nomin',
      text: 'Nomin’s last name is Bold',
      forUserId: t.ids.member,
    });
    await settle();

    const { data } = await t.owner().activities.list({
      targetType: 'customer',
      targetId: customer.id,
    });

    expect(data.find((entry) => entry.type === 'customer.updated')).toMatchObject({
      actorType: 'user',
      actorId: t.ids.member,
      agentKeyId: keyId,
      agentKeyName: 'Leave helper',
    });
    expect(data.find((entry) => entry.type === 'customer.created')).toMatchObject({
      actorId: t.ids.owner,
      agentKeyId: null,
      agentKeyName: null,
    });
  });

  it('names the agent key on an event it delivers, and null for a person’s own change', async () => {
    const byPerson = await t.owner().customers.create({ firstName: 'Oyun' });
    const byAgent = await t.owner().customers.create({ firstName: 'Gerel' });

    await t.member().customers.update({ id: byPerson.id, lastName: 'Bat' });
    model.script(
      inSteps(
        {
          tool: 'callApi',
          input: { procedure: 'customers.update', input: { id: byAgent.id, lastName: 'Bat' } },
        },
        { text: 'Updated.' },
      ),
    );
    await t.hr().agents.pluginAsk({
      key: 'helper',
      instance: 'contacts',
      conversation: 'gerel',
      text: 'Gerel’s last name is Bat',
      forUserId: t.ids.member,
    });
    await settle();

    expect(updated(byPerson.id)).toEqual([
      { actorType: 'user', actorId: t.ids.member, agentKeyId: null },
    ]);
    expect(updated(byAgent.id)).toEqual([
      { actorType: 'user', actorId: t.ids.member, agentKeyId: keyId },
    ]);
  });

  it("tells a bot the change's title, and the agent key when an agent made it for a member", async () => {
    const bot = await t.hr().users.add({ fullName: 'Scout', bot: true });
    const byPerson = await t.owner().customers.create({ firstName: 'Saran' });
    const byAgent = await t.owner().customers.create({ firstName: 'Tuya' });

    await t.member().customers.update({ id: byPerson.id, ownerId: bot.id });
    model.script(
      inSteps(
        {
          tool: 'callApi',
          input: { procedure: 'customers.update', input: { id: byAgent.id, ownerId: bot.id } },
        },
        { text: 'Assigned.' },
      ),
    );
    await t.hr().agents.pluginAsk({
      key: 'helper',
      instance: 'contacts',
      conversation: 'tuya',
      text: 'Give Tuya to Scout',
      forUserId: t.ids.member,
    });
    await settle();

    const assigned = {
      userId: bot.id,
      plugin: 'hr',
      kind: 'core.customer.assigned',
      title: 'A customer was assigned to you',
      entityType: 'customer',
      actorType: 'user',
      actorId: t.ids.member,
      noteId: null,
      noteBody: null,
    };

    const notified = hr.received
      .flatMap((event) =>
        event.type === 'core.notification.created'
          ? [BotNotification.strict().parse(event.payload)]
          : [],
      )
      .toSorted((a, b) => Number(a.entityId === byAgent.id) - Number(b.entityId === byAgent.id));

    expect(notified).toEqual([
      { ...assigned, entityId: byPerson.id, agentKeyId: null },
      { ...assigned, entityId: byAgent.id, agentKeyId: keyId },
    ]);
  });
});
