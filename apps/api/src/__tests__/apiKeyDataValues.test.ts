import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { READ_CONTACTS } from './apiKeySupport';
import { adminDb, useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('API keys on contacts with Data Extensions fields', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const ids = { vip: '', tagged: '', plain: '', theirs: '' };

  beforeAll(async () => {
    const owner = t.owner();

    await owner.dataFields.create({
      recordType: 'core.customer',
      key: 'tier',
      label: 'Tier',
      type: 'text',
    });
    await t.other().dataFields.create({
      recordType: 'core.customer',
      key: 'tier',
      label: 'Tier',
      type: 'text',
    });

    const vip = await owner.tags.create({ type: 'customer', name: 'Values VIP' });

    const tagged = await owner.customers.create({
      firstName: 'Tagged',
      tagIds: [vip.id],
      values: { tier: 'gold' },
    });

    const plain = await owner.customers.create({ firstName: 'Plain', values: { tier: 'bronze' } });

    const theirs = await t.other().customers.create({
      firstName: 'Theirs',
      values: { tier: 'secret' },
    });

    Object.assign(ids, { vip: vip.id, tagged: tagged.id, plain: plain.id, theirs: theirs.id });
  });

  const contactsKey = async (tagIds: string[] = []) =>
    t.client(
      (
        await t.owner().apiKeys.create({
          ...READ_CONTACTS,
          name: 'Values',
          areas: { contacts: 'write' },
          tagIds,
          lifetimeDays: 30,
        })
      ).key,
    );

  it("reads and writes a customer's values with a key", async () => {
    const client = await contactsKey();

    expect(await client.customers.get({ id: ids.plain })).toMatchObject({
      values: { tier: 'bronze' },
    });
    expect((await client.customers.list({ limit: 100 })).data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: ids.tagged, values: { tier: 'gold' } }),
      ]),
    );
    expect(
      await client.customers.update({ id: ids.plain, lastName: 'Bat', values: { tier: 'silver' } }),
    ).toMatchObject({ lastName: 'Bat', values: { tier: 'silver' } });
    expect(
      await client.customers.create({ firstName: 'New', values: { tier: 'gold' } }),
    ).toMatchObject({ values: { tier: 'gold' } });
  });

  it("keeps a key with contact limits to its contacts' values", async () => {
    const client = await contactsKey([ids.vip]);

    expect(await client.customers.get({ id: ids.tagged })).toMatchObject({
      values: { tier: 'gold' },
    });
    expect((await client.customers.list({ limit: 100 })).data.map((row) => row.id)).toEqual([
      ids.tagged,
    ]);
    await expect(client.customers.get({ id: ids.plain })).rejects.toMatchObject({ status: 404 });
    await expect(
      client.customers.update({ id: ids.plain, values: { tier: 'stolen' } }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      client.customers.create({ firstName: 'Untagged', values: { tier: 'gold' } }),
    ).rejects.toMatchObject({ code: 'KEY_NOT_ALLOWED', data: { rule: 'rows' } });
    expect(await t.owner().customers.get({ id: ids.plain })).toMatchObject({
      values: { tier: 'silver' },
    });
  });

  it("never shows a key another organisation's contacts or values", async () => {
    const client = await contactsKey();

    await expect(client.customers.get({ id: ids.theirs })).rejects.toMatchObject({ status: 404 });
    await expect(
      client.customers.update({ id: ids.theirs, values: { tier: 'stolen' } }),
    ).rejects.toMatchObject({ status: 404 });

    const seen = await adminDb().transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.org_id', ${t.ids.org}, true)`);
      await tx.execute(sql`set local role erxes_core_keyed`);

      const { rows } = await tx.execute(
        sql`select record_id from ${sql.identifier(`data_${t.ids.otherOrg}`)}.ext_core_customer`,
      );

      return rows;
    });

    expect(seen).toEqual([]);
    expect(await t.other().customers.get({ id: ids.theirs })).toMatchObject({
      values: { tier: 'secret' },
    });
  });
});
