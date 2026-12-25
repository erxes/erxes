import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('customers for plugins (find or create)', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  it('finds by email or phone (any of theirs), or creates, once, even when asked twice at once', async () => {
    const hr = t.hr();

    const [first, second] = await Promise.all([
      hr.customers.findOrCreate({ primaryEmail: 'Applicant@Mail.mn', firstName: 'Saraa' }),
      hr.customers.findOrCreate({ primaryEmail: 'applicant@mail.mn' }),
    ]);

    expect([first.created, second.created].toSorted((a, b) => Number(a) - Number(b))).toEqual([
      false,
      true,
    ]);
    expect(first.customer.id).toBe(second.customer.id);

    const { id } = first.customer;

    // Another of their numbers and emails find them too.
    await t.owner().customers.update({ id, phones: ['99112233'], primaryPhone: '99112233' });
    expect(await hr.customers.findOrCreate({ primaryPhone: '9911 2233' })).toMatchObject({
      created: false,
      customer: { id },
    });

    // The plugin can read what it found; the audit log says the plugin created it.
    expect((await hr.customers.get({ id })).primaryEmail).toBe('applicant@mail.mn');

    const audit = await t.owner().audit.list({ targetId: id, action: 'customer.created' });

    expect(audit.data[0]).toMatchObject({ actorType: 'plugin', actorId: 'hr', source: 'hr' });
  });

  it('finds a Mongolian phone with or without +976, the exact spelling first', async () => {
    const hr = t.hr();
    const byPhone = (primaryPhone: string) => hr.customers.findOrCreate({ primaryPhone });

    await t.owner().organizations.update({ country: 'MN' });

    const imported = await t.owner().customers.create({ firstName: 'Bold', phones: ['88112233'] });

    const typed = await t
      .owner()
      .customers.create({ firstName: 'Saraa', phones: ['+97688445566'] });

    for (const phone of ['88112233', '+976 8811-2233', '97688112233'])
      expect(await byPhone(phone)).toMatchObject({ created: false, customer: { id: imported.id } });

    expect(await byPhone('88445566')).toMatchObject({ created: false, customer: { id: typed.id } });

    const [one, two] = await Promise.all([byPhone('88990011'), byPhone('+97688990011')]);

    expect(one.customer.id).toBe(two.customer.id);
    expect([one.created, two.created]).toContain(false);

    const exact = await t.owner().customers.create({ firstName: 'Dorj', phones: ['+97688112233'] });

    expect((await byPhone('+97688112233')).customer.id).toBe(exact.id);
    expect((await byPhone('88112233')).customer.id).toBe(imported.id);

    await t.owner().customers.create({
      firstName: 'Tuya',
      primaryPhone: '95556677',
      phones: ['95556677', '95550011'],
    });

    const main = await t.owner().customers.create({ firstName: 'Nara', phones: ['95550011'] });

    for (const phone of ['95550011', '+97695550011', '97695550011'])
      expect((await byPhone(phone)).customer.id).toBe(main.id);

    await t.owner().customers.create({
      firstName: 'Tsetseg',
      primaryPhone: '93330001',
      phones: ['93330001', '+97693332211'],
    });

    const holder = await t.owner().customers.create({ firstName: 'Bat', phones: ['93332211'] });

    expect((await byPhone('+97693332211')).customer.id).toBe(holder.id);

    const wife = await t
      .owner()
      .customers.create({ firstName: 'Oyun', primaryPhone: '94440001', phones: ['94443322'] });

    await t
      .owner()
      .customers.create({ firstName: 'Ganbat', primaryPhone: '94440002', phones: ['94443322'] });

    await t.owner().customers.update({ id: wife.id, firstName: 'Oyuna' });
    expect((await byPhone('+97694443322')).customer.id).toBe(wife.id);

    await t.other().organizations.update({ country: 'MN' });

    const elsewhere = await t
      .hr(t.ids.otherOrg)
      .customers.findOrCreate({ primaryPhone: '95550011' });

    expect(elsewhere.created).toBe(true);

    expect((await byPhone('+97788112233')).created).toBe(true);
    expect((await byPhone('8811223')).created).toBe(true);
  });

  it('keeps +976 and local numbers apart outside Mongolia, where they are other people', async () => {
    await t.owner().organizations.update({ country: 'DK' });

    const dane = await t.owner().customers.create({ firstName: 'Mette', phones: ['77112233'] });
    const caller = await t.hr().customers.findOrCreate({ primaryPhone: '+97677112233' });

    expect(caller.created).toBe(true);
    expect(caller.customer.id).not.toBe(dane.id);
  });

  it('creates a customer known only by name each time, as create does', async () => {
    const hr = t.hr();

    const first = await hr.customers.findOrCreate({ firstName: 'Walk-in', lastName: 'Guest' });
    const second = await hr.customers.findOrCreate({ firstName: 'Walk-in', lastName: 'Guest' });

    expect(first).toMatchObject({
      created: true,
      customer: { firstName: 'Walk-in', primaryEmail: null, primaryPhone: null },
    });
    expect(second.created).toBe(true);
    expect(second.customer.id).not.toBe(first.customer.id);
  });

  it('refuses a call with nothing to find or name, naming the fields it needs', async () => {
    await expect(t.hr().customers.findOrCreate({ firstName: '  ' })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_INPUT',
      data: {
        issues: [
          { path: [], message: 'firstName, lastName, primaryEmail or primaryPhone is required' },
        ],
      },
    });
  });

  it('needs the customers scopes', async () => {
    const service = t.client(await t.pluginToken());

    await service.plugins.registerManifest({
      title: 'HR',
      version: '1',
      scopes: ['notifications:write'],
    });

    const narrow = t.hr();

    await expect(
      narrow.customers.findOrCreate({ primaryEmail: 'x@mail.mn' }),
    ).rejects.toMatchObject({ code: 'SCOPE_REQUIRED' });
    await expect(narrow.customers.list({})).rejects.toMatchObject({ code: 'SCOPE_REQUIRED' });
  });
});
