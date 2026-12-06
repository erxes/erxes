import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useDynamics } from './msdynamics';
import { useTwoOrgs } from './support';

const codesOf = (rows: { code: string }[]) => rows.map((row) => row.code).toSorted();

describe('Microsoft Dynamics check pages', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { fake, keys, otherOrigin } = useDynamics();

  beforeAll(async () => {
    await t.owner().integrations.connect({ key: 'msdynamics', name: 'Betastar', keys: keys() });
  });

  it('checks products against the items and syncs the rows picked', async () => {
    await t.owner().products.create({ kind: 'goods', name: 'Old name', code: 'cp-2', price: 100 });
    await t.owner().products.create({ kind: 'goods', name: 'Gone from MSD', code: 'CP-OLD' });
    await t.owner().products.create({ kind: 'goods', name: 'Blocked', code: 'CP-B' });
    await t
      .owner()
      .products.create({ kind: 'goods', name: 'Same', code: 'CP-3', unit: 'pcs', price: 500 });

    fake.items.push(
      { No: 'CP-1', Description: 'Reposado', Type: 'Inventory', Unit_Price: 178_000 },
      { No: 'CP-2', Description: 'Anchovy', Type: 'Inventory', Unit_Price: 29_000 },
      { No: 'CP-3', Description: 'Same', Type: 'Inventory', Unit_Price: 5 },
      { No: 'CP-B', Description: 'Blocked', Type: 'Inventory', Unit_Price: 5, Blocked: true },
    );

    const check = await t.owner().msdynamics.check({ kind: 'products' });

    // Items by the filter, then every item's number: a blocked item is filtered out, not gone.
    expect(fake.filters).toContain('Blocked ne true');
    expect(fake.filters).toContain(null);

    expect(codesOf(check.create)).toEqual(['CP-1']);
    expect(codesOf(check.update)).toEqual(['CP-2']);
    expect(check.update[0]).toMatchObject({
      msd: { name: 'Anchovy' },
      erxes: { name: 'Old name' },
    });
    expect(codesOf(check.delete)).toEqual(['CP-OLD']);
    expect(check.matched).toBe(1);

    const created = await t
      .owner()
      .msdynamics.sync({ kind: 'products', action: 'create', codes: ['CP-1', 'NOPE'] });

    expect(created.done).toBe(1);
    expect(created.failed.map(({ code }) => code)).toEqual(['NOPE']);
    expect(created.failed[0]?.error).toContain('check again');
    await t.owner().msdynamics.sync({ kind: 'products', action: 'update', codes: ['CP-2'] });
    await t.owner().msdynamics.sync({ kind: 'products', action: 'delete', codes: ['CP-OLD'] });

    expect(await t.owner().msdynamics.check({ kind: 'products' })).toMatchObject({
      create: [],
      update: [],
      delete: [],
      matched: 3,
    });
    // Deleted means archived: its sales keep it.
    expect(
      (await t.owner().products.list({ search: 'Gone from MSD', status: 'archived' })).data,
    ).toHaveLength(1);

    // Back in Microsoft Dynamics: the archived product is restored, not made twice.
    fake.items.push({ No: 'CP-OLD', Description: 'Back again', Type: 'Inventory' });

    const back = await t.owner().msdynamics.check({ kind: 'products' });

    expect(back.create).toEqual([]);
    expect(codesOf(back.update)).toEqual(['CP-OLD']);

    await t.owner().msdynamics.sync({ kind: 'products', action: 'update', codes: ['CP-OLD'] });

    expect((await t.owner().products.list({ search: 'Back again' })).data).toMatchObject([
      { code: 'CP-OLD', status: 'active' },
    ]);
  });

  it('refuses a catalog it cannot read whole, or a next page on another host', async () => {
    fake.items.push({ No: 'CP-1' }, { No: 'CP-2' }, { No: 'CP-3' });
    fake.nextOrigin = otherOrigin();

    await expect(t.owner().msdynamics.check({ kind: 'products' })).rejects.toMatchObject({
      code: 'GATEWAY_REFUSED',
    });
    // The credentials never went to the other host.
    expect(fake.hosts.every((host) => host?.startsWith('127.0.0.1'))).toBe(true);

    fake.nextOrigin = null;
    fake.endless = true;

    await expect(t.owner().msdynamics.check({ kind: 'products' })).rejects.toMatchObject({
      code: 'GATEWAY_REFUSED',
    });
  });

  it('refuses an action a kind does not have', async () => {
    await expect(
      t.owner().msdynamics.sync({ kind: 'prices', action: 'create', codes: ['PR-1'] }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(
      t.owner().msdynamics.sync({ kind: 'customers', action: 'delete', codes: ['CU-1'] }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('checks categories, making parents before their children', async () => {
    await t.owner().productCategories.create({ name: 'Stale', code: 'STALE' });

    fake.categories.push(
      { Code: 'BEER', Description: 'Beer', Parent_Category: 'DRINKS' },
      { Code: 'DRINKS', Description: 'Drinks' },
    );

    const check = await t.owner().msdynamics.check({ kind: 'categories' });

    expect(check.create.map((row) => row.code)).toEqual(['DRINKS', 'BEER']);
    expect(codesOf(check.delete)).toContain('STALE');

    await t
      .owner()
      .msdynamics.sync({ kind: 'categories', action: 'create', codes: ['BEER', 'DRINKS'] });
    await t.owner().msdynamics.sync({ kind: 'categories', action: 'delete', codes: ['STALE'] });

    const categories = (await t.owner().productCategories.list()).data;
    const drinks = categories.find((category) => category.code === 'DRINKS');

    expect(categories.find((category) => category.code === 'BEER')?.parentId).toBe(drinks?.id);
    expect(categories.some((category) => category.code === 'STALE')).toBe(false);
  });

  it('checks prices by the price priority and changes only prices', async () => {
    await t.owner().exchangeRates.create({ rateCurrency: 'EUR', rate: 1.25, date: '2026-01-01' });
    await t.owner().products.create({ kind: 'goods', name: 'Lager', code: 'PR-1', price: 100 });
    await t.owner().products.create({ kind: 'goods', name: 'Gin', code: 'PR-2', price: 100 });
    await t.owner().products.create({ kind: 'goods', name: 'Rum', code: 'PR-3', price: 100 });
    await t.owner().products.create({ kind: 'goods', name: 'Cider', code: 'PR-4', price: 100 });

    fake.prices.push(
      { Item_No: 'PR-1', Sales_Code: 'RETAIL', Unit_Price: 60 },
      { Item_No: 'PR-1', Sales_Code: 'ONLINE', Unit_Price: 55 },
      { Item_No: 'PR-1', Sales_Code: 'ONLINE', Unit_Price: 40, Ending_Date: '2001-01-01' },
      { Item_No: 'PR-2', Sales_Code: '', Unit_Price: 20, Currency_Code: 'EUR' },
      // EUR 22 is 27.50 here: the 25 in the organisation's own currency is cheaper.
      { Item_No: 'PR-3', Sales_Code: '', Unit_Price: 22, Currency_Code: 'EUR' },
      { Item_No: 'PR-3', Sales_Code: '', Unit_Price: 25 },
      // From 12 up is a bulk price: the price for one is 15.
      { Item_No: 'PR-4', Sales_Code: '', Unit_Price: 10, Minimum_Quantity: 12 },
      { Item_No: 'PR-4', Sales_Code: '', Unit_Price: 15, Minimum_Quantity: 0 },
    );

    const check = await t.owner().msdynamics.check({ kind: 'prices' });

    expect(check.update.map(({ code, msd }) => `${code} ${String(msd?.price)}`).toSorted()).toEqual(
      ['PR-1 55', 'PR-2 25', 'PR-3 25', 'PR-4 15'],
    );
    expect(fake.priceFilters).toEqual([
      "Sales_Code eq 'ONLINE' or Sales_Code eq 'RETAIL' or Sales_Code eq ''",
    ]);

    await t.owner().msdynamics.sync({ kind: 'prices', action: 'update', codes: ['PR-1', 'PR-2'] });

    expect(
      (await t.owner().products.list({ search: 'PR-' })).data
        .map(({ code, price }) => `${code} ${price}`)
        .toSorted(),
    ).toEqual(['PR-1 5500', 'PR-2 2500', 'PR-3 100', 'PR-4 100']);

    // The prices check owns prices: the products check doesn't undo them with the item's own.
    fake.items.push({ No: 'PR-1', Description: 'Lager', Type: 'Inventory', Unit_Price: 999 });

    const products = await t.owner().msdynamics.check({ kind: 'products' });

    expect(products.update.map(({ code }) => code)).not.toContain('PR-1');
  });

  it('checks customers: a company as a company, anyone else as a customer', async () => {
    fake.customers.push(
      {
        No: 'C-1',
        Name: 'Bat Dorj',
        Phone_No: '99112233',
        E_Mail: 'Bat@Example.mn',
        Partner_Type: 'Person',
      },
      { No: 'C-2', Name: 'Betastar LLC', Phone_No: '77001122', Partner_Type: 'Company' },
    );

    expect(codesOf((await t.owner().msdynamics.check({ kind: 'customers' })).create)).toEqual([
      'C-1',
      'C-2',
    ]);

    await t.owner().msdynamics.sync({ kind: 'customers', action: 'create', codes: ['C-1', 'C-2'] });

    expect((await t.owner().customers.list({ search: 'Bat Dorj' })).data[0]).toMatchObject({
      code: 'C-1',
      primaryEmail: 'bat@example.mn',
    });
    expect((await t.owner().companies.list({ search: 'Betastar' })).data[0]).toMatchObject({
      code: 'C-2',
    });

    fake.customers[1] = { ...fake.customers[1], Name: 'Betastar Trade LLC' };

    const again = await t.owner().msdynamics.check({ kind: 'customers' });

    expect(again).toMatchObject({ create: [], delete: [], matched: 1 });
    expect(again.update.map(({ code, erxes }) => [code, erxes?.type])).toEqual([
      ['C-2', 'company'],
    ]);
  });

  it('keeps each sync in the history, with who ran it and what failed', async () => {
    const { data } = await t.owner().msdynamics.history({ kind: 'products' });

    expect(data.map(({ action, done }) => [action, done])).toEqual([
      ['update', 1],
      ['delete', 1],
      ['update', 1],
      ['create', 1],
    ]);
    expect(data[3]?.failed.map(({ code }) => code)).toEqual(['NOPE']);
    expect(data[3]?.memberName).toBeTruthy();
  });

  it('is for members who manage integrations, of an organisation with a connection', async () => {
    await expect(t.member().msdynamics.check({ kind: 'products' })).rejects.toMatchObject({
      status: 403,
    });
    await expect(t.other().msdynamics.check({ kind: 'products' })).rejects.toMatchObject({
      status: 409,
      code: 'NOT_CONNECTED',
    });
  });
});
