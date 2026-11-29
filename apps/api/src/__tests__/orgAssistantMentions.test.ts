import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { follow, userPartsOf } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, systemOf, userTextOf } from './fakeModel';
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
      note: {
        body: 'Bold has two open deals.',
        mentions: [t.ids.owner],
        fileIds: [],
        waiting: false,
      },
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

  it('asks the model the note with the record it is on, in a chat of the asker', async () => {
    model.script(() => ({ text: 'Yes, twice.' }));

    const customer = await t.owner().customers.create({ firstName: 'Gobi' });

    const body =
      '@Deal desk did Gobi order cashmere from us this winter, and did they pay on time?';

    await t.owner().activities.addNote({
      targetType: 'customer',
      targetId: customer.id,
      body,
      mentions: [agent.userId],
    });

    await settle();

    const asked = userTextOf(model.chats().at(-1));

    expect(asked).toContain(`customer ${customer.id}`);
    expect(asked).toContain(body);

    const thread = (await t.owner().assistant.threads({})).data.find(
      (row) => row.title === body.slice(0, 80),
    );

    expect(thread).toMatchObject({ actsAs: agent.userId });
    expect(userPartsOf(await follow(t.owner(), thread?.id ?? ''))).toEqual([
      [{ type: 'text', text: body }],
    ]);
  });

  it('links a mention on a plugin record to where the plugin opens it', async () => {
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '1',
      scopes: ['activities:write'],
      timelines: [
        { type: 'hr.employee', label: 'Employee', link: '/hr/employees/{id}' },
        { type: 'hr.leave', label: 'Leave' },
      ],
    });

    await t.owner().activities.addNote({
      targetType: 'hr.employee',
      targetId: 'emp-7',
      body: '@member starts Monday',
      mentions: [t.ids.member],
    });

    const mentioned = async () =>
      (await t.member().notifications.list({ kind: 'core.note.mentioned' })).data[0];

    expect(await mentioned()).toMatchObject({
      title: 'You were mentioned in a note on Employee',
      data: { record: 'Employee', context: 'on' },
      link: '/hr/employees/emp-7',
    });

    await t.owner().activities.addNote({
      targetType: 'hr.leave',
      targetId: 'leave-3',
      body: '@member back on Friday',
      mentions: [t.ids.member],
    });

    expect(await mentioned()).toMatchObject({
      title: 'You were mentioned in a note on Leave',
      body: '@member back on Friday',
      link: null,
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

    await t.owner().users.update({ id: t.ids.member, role: 'admin' });

    expect(await answerOf(t.member())).toMatchObject({
      body: 'Secret paid 9,000,000 last year.',
      hidden: false,
    });

    await t.owner().users.update({ id: t.ids.member, role: 'member' });
  });

  it('tells the asker it answered, without a name for a record that has none', async () => {
    model.script(() => ({ text: 'No orders yet.' }));

    const customer = await t.owner().customers.create({ firstName: 'Unnamed' });

    await t.owner().customers.update({ id: customer.id, firstName: null });

    await t.owner().activities.addNote({
      targetType: 'customer',
      targetId: customer.id,
      body: '@Deal desk any orders?',
      mentions: [agent.userId],
    });

    await settle();

    const { data } = await t.owner().notifications.list({ kind: 'core.note.mentioned' });

    expect(data[0]).toMatchObject({
      title: 'Deal desk answered you',
      data: { record: null, context: 'assistant', agent: 'Deal desk' },
      link: `/contacts/customers/${customer.id}`,
    });
  });

  it('answers each of two notes asked before it gets to either', async () => {
    model.script(() => ({ text: 'On it.' }));

    const customer = await t.owner().customers.create({ firstName: 'Twice' });

    const ask = (body: string) =>
      t.owner().activities.addNote({
        targetType: 'customer',
        targetId: customer.id,
        body,
        mentions: [agent.userId],
      });

    const first = await ask('@Deal desk first question');
    const second = await ask('@Deal desk second question');

    await settle();

    const replies = (await notesOn(t.owner(), customer.id)).map((entry) => entry.note?.replyTo);

    expect(replies).toEqual(expect.arrayContaining([first.id, second.id]));
  });

  it('doesn’t act for a teammate disabled before it answered', async () => {
    const customer = await t.owner().customers.create({ firstName: 'Left' });

    const asked = await t.member().activities.addNote({
      targetType: 'customer',
      targetId: customer.id,
      body: '@Deal desk what did they buy?',
      mentions: [agent.userId],
    });

    await t.owner().users.disable({ id: t.ids.member });
    await settle();
    await t.owner().users.enable({ id: t.ids.member });

    const reply = (await notesOn(t.owner(), customer.id)).find(
      (entry) => entry.note?.replyTo === asked.id,
    );

    expect(reply?.note?.body).toBe('The agent or its member is not active');
  });

  it('names the company a mention is on, cuts a long note short, and skips its author', async () => {
    const company = await t.owner().companies.create({ primaryName: 'Orchid LLC' });
    const long = `@member ${'call them about the renewal '.repeat(6)}`;
    const full = `@member ${'x'.repeat(132)}`;

    const note = (body: string) =>
      t.owner().activities.addNote({
        targetType: 'company',
        targetId: company.id,
        body,
        mentions: [t.ids.owner, t.ids.member],
      });

    const mentioned = async (api: CoreClient) =>
      (await api.notifications.list({ kind: 'core.note.mentioned' })).data.filter(
        (row) => row.link === `/contacts/companies/${company.id}`,
      );

    await note(long);

    expect(await mentioned(t.member())).toMatchObject([
      {
        title: 'You were mentioned in a note on Orchid LLC',
        body: `${long.slice(0, 140)}…`,
        data: { record: 'Orchid LLC', context: 'on' },
      },
    ]);

    await note(full);

    expect((await mentioned(t.member()))[0]?.body).toBe(full);
    expect(await mentioned(t.owner())).toEqual([]);
  });
});
