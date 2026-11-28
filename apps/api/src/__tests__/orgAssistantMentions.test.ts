import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel } from './fakeModel';
import { settle } from './settle';
import { type CoreClient, useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0042';

const agentIdOf = async (api: CoreClient) => {
  const { data } = await api.users.list({ kind: 'agent', limit: 10 });

  return data[0]?.id ?? '';
};

const notesOn = async (api: CoreClient, targetId: string) =>
  (await api.activities.list({ targetType: 'customer', targetId, kind: 'notes' })).data;

describe('mentioning the org assistant in a note', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterAll(() => model.close());

  it('answers with a note under the one that mentioned it, and tells the asker', async () => {
    model.script(() => ({ text: 'Bold has two open deals.' }));

    const agentId = await agentIdOf(t.owner());
    const customer = await t.owner().customers.create({ firstName: 'Bold' });

    const asked = await t.owner().activities.addNote({
      targetType: 'customer',
      targetId: customer.id,
      body: '@Org assistant how many open deals?',
      mentions: [agentId],
    });

    expect(asked.note?.waiting).toBe(true);

    await settle();

    const notes = await notesOn(t.owner(), customer.id);

    expect(notes.find((entry) => entry.note?.replyTo === asked.id)).toMatchObject({
      actorId: agentId,
      actorKind: 'agent',
      actorName: 'Org assistant',
      note: { body: 'Bold has two open deals.', mentions: [t.ids.owner], waiting: false },
    });
    expect(notes.find((entry) => entry.id === asked.id)?.note?.waiting).toBe(false);

    const { data } = await t.owner().notifications.list({ kind: 'core.note.mentioned' });

    expect(data[0]).toMatchObject({
      body: 'Bold has two open deals.',
      link: `/contacts/customers/${customer.id}`,
    });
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

    expect(data[0]).toMatchObject({ link: '/hr/employees/emp-7' });
  });

  it('says in its answer that its role can’t see the record', async () => {
    const agentId = await agentIdOf(t.owner());

    const role = await t.owner().roles.create({
      name: 'No contacts',
      permissions: ['automations.view'],
    });

    await t.owner().users.update({ id: agentId, role: role.key });

    const customer = await t.owner().customers.create({ firstName: 'Hidden' });

    const asked = await t.owner().activities.addNote({
      targetType: 'customer',
      targetId: customer.id,
      body: '@Org assistant who is this?',
      mentions: [agentId],
    });

    await settle();

    const reply = (await notesOn(t.owner(), customer.id)).find(
      (entry) => entry.note?.replyTo === asked.id,
    );

    expect(reply?.note?.body).toBe("The org assistant's role doesn't allow contacts.view");
  });
});
