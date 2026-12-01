import { describe, expect, it, onTestFinished } from 'vite-plus/test';
import { rotatePluginSecret } from '~/modules/plugins/plugins.service';
import { useTestDatabase } from './db';
import { pluginApi } from './pluginApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

describe('contacts and members for plugins', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  it('lists, searches, creates, updates and links contacts, as the plugin', async () => {
    const xy = t.xy();

    // A chat visitor known only by name: no email or phone to find them by.
    const visitor = await xy.customers.create({ firstName: 'Bold', state: 'lead' });

    expect(visitor).toMatchObject({ state: 'lead', source: 'plugin' });

    const updated = await xy.customers.update({
      id: visitor.id,
      primaryEmail: 'bold@mail.mn',
      emails: ['bold@mail.mn'],
    });

    expect(updated.primaryEmail).toBe('bold@mail.mn');
    expect((await xy.customers.list({ search: 'bold@mail' })).data.map((row) => row.id)).toEqual([
      visitor.id,
    ]);

    const company = await xy.companies.create({ primaryName: 'Nomad LLC' });

    await xy.companies.update({ id: company.id, website: 'https://nomad.mn' });
    await xy.customers.linkCompany({ id: visitor.id, companyId: company.id, role: 'Buyer' });

    expect((await xy.customers.companies({ id: visitor.id })).data[0]).toMatchObject({
      id: company.id,
    });
    expect((await xy.companies.people({ id: company.id })).data[0]).toMatchObject({
      id: visitor.id,
    });
    expect((await xy.companies.list({ search: 'Nomad' })).data[0]).toMatchObject({
      id: company.id,
      website: 'https://nomad.mn',
    });

    // The audit log names the plugin, and the other organisation sees none of it.
    const audit = await t.owner().audit.list({ targetId: visitor.id, action: 'customer.updated' });

    expect(audit.data[0]).toMatchObject({ actorType: 'plugin', actorId: 'xy' });
    expect((await t.other().customers.list({ search: 'bold' })).data).toEqual([]);
  });

  it('tells a plugin that keeps contacts when a customer or company is deleted', async () => {
    const api = await pluginApi(t.url(''), 'wayne');

    onTestFinished(api.close);

    const secret = await rotatePluginSecret('wayne');

    const token = async (org?: string) =>
      (
        await t.client().plugins.token({
          grant_type: 'client_credentials',
          client_id: 'wayne',
          client_secret: secret,
          org,
        })
      ).access_token;

    await t.client(await token()).plugins.registerManifest({
      title: 'Wayne',
      version: '1',
      api: { url: api.url },
      scopes: ['customers:read'],
      subscriptions: ['core.customer.deleted', 'core.company.deleted'],
    });
    await token(t.ids.org);

    const owner = t.owner();
    const customer = await owner.customers.create({ firstName: 'Gone' });
    const company = await owner.companies.create({ primaryName: 'Gone LLC' });

    await owner.customers.remove({ ids: [customer.id] });
    await owner.companies.remove({ ids: [company.id] });
    await settle();

    expect(api.subjects).toEqual(
      expect.arrayContaining([
        { type: 'core.customer.deleted', subjectType: 'customer', subjectId: customer.id },
        { type: 'core.company.deleted', subjectType: 'company', subjectId: company.id },
      ]),
    );
    expect(api.subjects).toHaveLength(2);
  });

  it('reads team members', async () => {
    const xy = t.xy();

    const team = await xy.users.list({ isActive: true });

    expect(
      team.data.map((user) => user.email ?? '').toSorted((a, b) => a.localeCompare(b)),
    ).toEqual(['member@acme.mn', 'owner@acme.mn']);
    expect(await xy.users.get({ id: t.ids.member })).toMatchObject({ email: 'member@acme.mn' });
  });

  it('needs the scopes, and leaves deleting, merging, tagging and the team to members', async () => {
    const service = t.client(await t.pluginToken());

    await service.plugins.registerManifest({
      title: 'XY',
      version: '1',
      scopes: ['customers:read'],
    });

    const reader = t.xy();
    const { id } = await t.owner().customers.create({ firstName: 'Saraa' });

    expect((await reader.customers.list({})).data.map((row) => row.id)).toContain(id);
    await expect(reader.customers.update({ id, firstName: 'Sara' })).rejects.toMatchObject({
      code: 'SCOPE_REQUIRED',
    });
    await expect(reader.companies.create({ primaryName: 'Gobi' })).rejects.toMatchObject({
      code: 'SCOPE_REQUIRED',
    });
    await expect(reader.users.list({})).rejects.toMatchObject({ code: 'SCOPE_REQUIRED' });
    await expect(reader.customers.remove({ ids: [id] })).rejects.toMatchObject({
      code: 'MEMBERS_ONLY',
    });
    const twin = await t.owner().customers.create({ firstName: 'Saraa' });

    await expect(reader.customers.merge({ keepId: id, ids: [id, twin.id] })).rejects.toMatchObject({
      code: 'MEMBERS_ONLY',
    });
    await expect(reader.customers.tag({ ids: [id], add: [] })).rejects.toMatchObject({
      code: 'MEMBERS_ONLY',
    });
    await expect(reader.users.invite({ email: 'x@acme.mn' })).rejects.toMatchObject({
      code: 'MEMBERS_ONLY',
    });
  });
});
