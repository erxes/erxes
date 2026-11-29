import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, systemOf } from './fakeModel';
import { settle } from './settle';
import { type CoreClient, useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0042';

const notesOn = async (api: CoreClient, targetId: string) =>
  (await api.activities.list({ targetType: 'customer', targetId, kind: 'notes' })).data;

describe('mentioning an agent in a note', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let agent: Awaited<ReturnType<typeof teamAgent>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    agent = await teamAgent(t.owner(), 'Deal desk', {
      areas: { contacts: 'write', products: 'read' },
    });
  });

  afterAll(() => model.close());

  it('answers with a note under the one that mentioned it, and tells the asker', async () => {
    model.script(() => ({ text: 'Bold has two open deals.' }));

    const customer = await t.owner().customers.create({ firstName: 'Bold' });

    const asked = await t.owner().activities.addNote({
      targetType: 'customer',
      targetId: customer.id,
      body: '@Deal desk how many open deals?',
      mentions: [agent.userId],
    });

    expect(asked.note?.waiting).toBe(true);

    await settle();

    const notes = await notesOn(t.owner(), customer.id);

    expect(notes.find((entry) => entry.note?.replyTo === asked.id)).toMatchObject({
      actorId: agent.userId,
      actorKind: 'agent',
      actorName: 'Deal desk',
      note: { body: 'Bold has two open deals.', mentions: [t.ids.owner], waiting: false },
    });
    expect(notes.find((entry) => entry.id === asked.id)?.note?.waiting).toBe(false);

    const { data } = await t.owner().notifications.list({ kind: 'core.note.mentioned' });

    expect(data[0]).toMatchObject({
      title: 'Deal desk answered you on Bold',
      data: { record: 'Bold', context: 'answered', agent: 'Deal desk' },
      body: 'Bold has two open deals.',
      link: `/contacts/customers/${customer.id}`,
    });
  });

  it('is answered by the agent it mentions, not another one', async () => {
    model.script(() => ({ text: 'Support here.' }));

    const support = await teamAgent(
      t.owner(),
      'Support desk',
      undefined,
      'Sign every answer as the support desk.',
    );

    const customer = await t.owner().customers.create({ firstName: 'Saraa' });

    const asked = await t.owner().activities.addNote({
      targetType: 'customer',
      targetId: customer.id,
      body: '@Support desk any open tickets?',
      mentions: [support.userId],
    });

    await settle();

    expect(
      (await notesOn(t.owner(), customer.id)).find((entry) => entry.note?.replyTo === asked.id),
    ).toMatchObject({ actorId: support.userId, actorName: 'Support desk' });
    expect(systemOf(model.chats().at(-1) ?? { model: '', messages: [] })).toContain(
      'Sign every answer as the support desk.',
    );
  });

  it('links a mention on a plugin record to where the plugin opens it', async () => {
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '1',
      scopes: ['activities:write'],
      timelines: [{ type: 'hr.employee', label: 'Employee', link: '/hr/employees/{id}' }],
    });

    await t.owner().activities.addNote({
      targetType: 'hr.employee',
      targetId: 'emp-7',
      body: '@member starts Monday',
      mentions: [t.ids.member],
    });

    const { data } = await t.member().notifications.list({ kind: 'core.note.mentioned' });

    expect(data[0]).toMatchObject({
      title: 'You were mentioned in a note on Employee',
      data: { record: 'Employee', context: 'on' },
      link: '/hr/employees/emp-7',
    });
  });

  it('says in its answer that its key can’t see the record', async () => {
    const blind = await teamAgent(t.owner(), 'Products only', { areas: { products: 'read' } });

    const customer = await t.owner().customers.create({ firstName: 'Hidden' });

    const asked = await t.owner().activities.addNote({
      targetType: 'customer',
      targetId: customer.id,
      body: '@Products only who is this?',
      mentions: [blind.userId],
    });

    await settle();

    const reply = (await notesOn(t.owner(), customer.id)).find(
      (entry) => entry.note?.replyTo === asked.id,
    );

    expect(reply?.note).toMatchObject({
      body: "The agent's access doesn't allow contacts.view",
      denied: { permission: 'contacts.view', lacking: 'agent' },
    });
  });

  it('hides its answer from teammates whose role doesn’t cover what it could use', async () => {
    model.script(() => ({ text: 'Secret paid 9,000,000 last year.' }));

    const customer = await t.owner().customers.create({ firstName: 'Secret' });

    const asked = await t.owner().activities.addNote({
      targetType: 'customer',
      targetId: customer.id,
      body: '@Deal desk what did they pay?',
      mentions: [agent.userId],
    });

    await settle();

    const answerOf = async (api: CoreClient) =>
      (await notesOn(api, customer.id)).find((entry) => entry.note?.replyTo === asked.id)?.note;

    expect(await answerOf(t.owner())).toMatchObject({
      body: 'Secret paid 9,000,000 last year.',
      hidden: false,
    });
    expect(await answerOf(t.member())).toMatchObject({ body: '', hidden: true });

    const found = await t.member().activities.list({
      targetType: 'customer',
      targetId: customer.id,
      q: '9,000,000',
    });

    expect(found.data).toEqual([]);
  });
});
