import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('product barcodes, units, vendor and codes', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  it('keeps several barcodes, each on one product, and finds a product by any of them', async () => {
    const tea = await t.owner().products.create({
      kind: 'goods',
      name: 'Green tea',
      shortName: 'Tea',
      barcodes: ['111', '222'],
    });

    expect(tea).toMatchObject({ shortName: 'Tea', barcodes: ['111', '222'], barcode: '111' });
    await expect(
      t.owner().products.create({ kind: 'goods', name: 'Copy', barcodes: ['333', '222'] }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'TAKEN',
      data: { field: 'barcodes', id: tea.id, values: ['222'] },
    });

    const found = async (search: string) =>
      (await t.owner().products.list({ search })).data.map((p) => p.id);

    expect(await found('222')).toEqual([tea.id]);
    expect(await found('tea')).toEqual([tea.id]);
    expect(await found('22')).toEqual([]);

    // The deprecated `barcode` replaces the first one, and null takes it out.
    expect((await t.owner().products.update({ id: tea.id, barcode: '999' })).barcodes).toEqual([
      '999',
      '222',
    ]);
    expect((await t.owner().products.update({ id: tea.id, barcode: null })).barcodes).toEqual([
      '222',
    ]);

    // Another organisation may use the same barcode.
    await t.other().products.create({ kind: 'goods', name: 'Tea', barcodes: ['222'] });
  });

  it('keeps sub units with their ratio, none of them the product’s own unit', async () => {
    const water = await t.owner().products.create({
      kind: 'goods',
      name: 'Water',
      unit: 'bottle',
      subUnits: [
        { unit: 'box', ratio: 12 },
        { unit: 'ml', ratio: 0.002 },
      ],
    });

    expect(water.subUnits).toEqual([
      { unit: 'box', ratio: 12 },
      { unit: 'ml', ratio: 0.002 },
    ]);
    await expect(t.owner().products.update({ id: water.id, unit: 'box' })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_INPUT',
    });
    await expect(
      t.owner().products.update({
        id: water.id,
        subUnits: [
          { unit: 'box', ratio: 12 },
          { unit: 'Box', ratio: 6 },
        ],
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      t.owner().products.update({ id: water.id, subUnits: [{ unit: 'box', ratio: 0 }] }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('names a vendor company of the organisation and follows it through a merge', async () => {
    const nomad = await t.owner().companies.create({ primaryName: 'Nomad LLC' });
    const nomin = await t.owner().companies.create({ primaryName: 'Nomin LLC' });
    const elsewhere = await t.other().companies.create({ primaryName: 'Elsewhere LLC' });

    const milk = await t
      .owner()
      .products.create({ kind: 'goods', name: 'Milk', vendorId: nomin.id });

    await t.owner().products.create({ kind: 'goods', name: 'Bread' });
    await expect(
      t.owner().products.update({ id: milk.id, vendorId: elsewhere.id }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_REFERENCE',
      data: { field: 'vendorId' },
    });

    const byVendor = async (vendorId: string) =>
      (await t.owner().products.list({ vendorId })).data.map((p) => p.name);

    expect(await byVendor(nomin.id)).toEqual(['Milk']);

    await t.owner().companies.merge({ ids: [nomad.id, nomin.id], keepId: nomad.id });
    expect((await t.owner().products.get({ id: milk.id })).vendorId).toBe(nomad.id);
    expect(await byVendor(nomad.id)).toEqual(['Milk']);
  });

  it('suggests the next code in a category, its subcategories included', async () => {
    const drinks = await t.owner().productCategories.create({ name: 'Drinks' });
    const juice = await t.owner().productCategories.create({ name: 'Juice', parentId: drinks.id });

    expect(await t.owner().products.nextCode({ categoryId: drinks.id })).toEqual({ code: null });

    await t
      .owner()
      .products.create({ kind: 'goods', name: 'Cola', code: 'A-009', categoryId: drinks.id });
    await t
      .owner()
      .products.create({ kind: 'goods', name: 'Kvass', code: 'A-8', categoryId: drinks.id });
    expect(await t.owner().products.nextCode({ categoryId: drinks.id })).toEqual({ code: 'A-010' });

    await t
      .owner()
      .products.create({ kind: 'goods', name: 'Apple', code: 'A-0100', categoryId: juice.id });
    expect(await t.owner().products.nextCode({ categoryId: drinks.id })).toEqual({
      code: 'A-0101',
    });
    expect(await t.owner().products.nextCode({ categoryId: juice.id })).toEqual({ code: 'A-0101' });
  });

  it('filters products by fractional stock between bounds', async () => {
    const owner = t.owner();
    const { id: categoryId } = await owner.productCategories.create({ name: 'Pantry' });
    const pantry = { kind: 'goods' as const, unit: 'kg', categoryId };
    const rice = await owner.products.create({ ...pantry, name: 'Rice' });
    const salt = await owner.products.create({ ...pantry, name: 'Salt' });

    await owner.products.create({ ...pantry, name: 'Sugar' });
    await t.hr().productInventories.set({
      items: [
        { productId: rice.id, remainder: 2.375 },
        { productId: salt.id, remainder: 0 },
      ],
    });

    const listed = async (bounds: { minRemainder?: number; maxRemainder?: number }) =>
      (await owner.products.list({ categoryId, ...bounds })).data.map((p) => p.name).toSorted();

    expect(await listed({ minRemainder: 2.3 })).toEqual(['Rice']);
    expect(await listed({ minRemainder: 2.4 })).toEqual([]);
    expect(await listed({ maxRemainder: 0 })).toEqual(['Salt', 'Sugar']);
    expect((await owner.productInventories.stock({ ids: rice.id })).data[0]?.remainder).toBe(2.375);
  });
});
