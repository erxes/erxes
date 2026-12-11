import { afterEach, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { say } from './broadcasts.fixture';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

/** Messages kept to start emails from. */
describe('email templates', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  afterEach(() => {
    config.saas.enabled = false;
  });

  it('keeps messages under one name each, for the organisation only', async () => {
    const owner = t.owner();

    const created = await owner.emailTemplates.create({
      name: 'Newsletter',
      content: say('Hello'),
    });

    expect(created).toMatchObject({ name: 'Newsletter', content: say('Hello') });
    await expect(
      owner.emailTemplates.create({ name: 'newsletter', content: say('Again') }),
    ).rejects.toMatchObject({ status: 409, code: 'TAKEN' });
    await expect(
      owner.emailTemplates.create({ name: 'Raw', content: { type: 'paragraph' } }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_INPUT' });

    const list = await owner.emailTemplates.list({ search: 'news' });

    expect(list.data).toEqual([expect.objectContaining({ id: created.id, name: 'Newsletter' })]);
    expect(list.data[0]).not.toHaveProperty('content');

    const changed = await owner.emailTemplates.update({
      id: created.id,
      name: 'Monthly',
      content: say('Changed'),
    });

    expect(changed).toMatchObject({ name: 'Monthly', content: say('Changed') });
    expect(await owner.emailTemplates.get({ id: created.id })).toMatchObject({ name: 'Monthly' });

    await expect(t.other().emailTemplates.get({ id: created.id })).rejects.toMatchObject({
      status: 404,
    });
    expect((await t.other().emailTemplates.list({})).data).toEqual([]);
    await expect(
      t.member().emailTemplates.create({ name: 'Mine', content: say('Hi') }),
    ).rejects.toMatchObject({ status: 403, code: 'NOT_ALLOWED' });

    expect(await owner.emailTemplates.remove({ id: created.id })).toEqual({ ok: true });
    await expect(owner.emailTemplates.get({ id: created.id })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('come with SaaS too', async () => {
    config.saas.enabled = true;

    const { id } = await t.owner().emailTemplates.create({ name: 'SaaS', content: say('Hi') });

    expect(await t.owner().emailTemplates.get({ id })).toMatchObject({ content: say('Hi') });
    expect((await t.owner().emailTemplates.list({ search: 'saas' })).data).toMatchObject([
      { id, name: 'SaaS' },
    ]);
  });

  it('are read by a member who edits automations, and changed only by one who edits broadcasts', async () => {
    const { id } = await t.owner().emailTemplates.create({ name: 'Shared', content: say('Hi') });

    const as = async (name: string, permissions: string[]) => {
      const { key } = await t.owner().roles.create({ name, permissions });

      await t.owner().users.update({ id: t.ids.member, role: key });
    };

    await as('Automations', ['automations.view', 'automations.manage']);

    expect((await t.member().emailTemplates.list({ search: 'shared' })).data).toMatchObject([
      { id },
    ]);
    expect(await t.member().emailTemplates.get({ id })).toMatchObject({ content: say('Hi') });

    await expect(
      t.member().emailTemplates.create({ name: 'Mine', content: say('Hi') }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'NOT_ALLOWED',
      data: { permission: 'broadcasts.manage' },
    });
    await expect(t.member().emailTemplates.update({ id, name: 'Changed' })).rejects.toMatchObject({
      status: 403,
      code: 'NOT_ALLOWED',
    });
    await expect(t.member().emailTemplates.remove({ id })).rejects.toMatchObject({
      status: 403,
      code: 'NOT_ALLOWED',
    });

    await as('Contacts', ['contacts.view']);

    await expect(t.member().emailTemplates.list({})).rejects.toMatchObject({
      status: 403,
      code: 'NOT_ALLOWED',
    });
  });
});
