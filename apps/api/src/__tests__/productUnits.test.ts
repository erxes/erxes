import { products } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { adminDb, useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('product barcodes, units and codes', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  it('keeps several barcodes, each once, and finds every product by any of them', async () => {
    const tea = await t.owner().products.create({
      kind: 'goods',
      name: 'Green tea',
      shortName: 'Tea',
      barcodes: ['111', '222', '111'],
    });

    expect(tea).toMatchObject({ shortName: 'Tea', barcodes: ['111', '222'], barcode: '111' });

    // The same goods kept apart by unit: another product with one of its barcodes.
    const box = await t
      .owner()
      .products.create({ kind: 'goods', name: 'Tea box', barcodes: ['333', '222'] });

    const found = async (search: string) =>
      (await t.owner().products.list({ search })).data.map((p) => p.id).toSorted();

    expect(await found('222')).toEqual([tea.id, box.id].toSorted());
    expect(await found('333')).toEqual([box.id]);
    await t.owner().products.archive({ id: box.id });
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

    // The old column follows the first barcode, for an API image from before (a rolling deploy
    // or a rollback reads it).
    const [stored] = await adminDb()
      .select({ barcode: products.barcode })
      .from(products)
      .where(eq(products.id, tea.id));

    expect(stored?.barcode).toBe('222');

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

  it('lists the products that share a barcode, and lets a product reorder its own', async () => {
    // Two saves of one barcode at once both keep it.
    const pair = await Promise.all(
      ['Cola', 'Cola 6-pack'].map((name) =>
        t.owner().products.create({ kind: 'goods', name, barcodes: ['4800001'] }),
      ),
    );

    const sprite = await t
      .owner()
      .products.create({ kind: 'goods', name: 'Sprite', barcodes: ['4800002'] });

    const duplicated = async (value: boolean) =>
      (
        await t.owner().products.list({
          filter: JSON.stringify({
            match: 'all',
            rules: [{ path: 'subject.duplicatedBarcodes', op: 'eq', value }],
          }),
        })
      ).data
        .map((product) => product.id)
        .toSorted();

    expect(await duplicated(true)).toEqual(pair.map((product) => product.id).toSorted());
    expect(await duplicated(false)).toContain(sprite.id);

    // A product reorders its own barcodes: the first is the receipt's.
    const juice = await t
      .owner()
      .products.create({ kind: 'goods', name: 'Juice', barcodes: ['501', '502'] });

    expect(
      (await t.owner().products.update({ id: juice.id, barcodes: ['502', '501'] })).barcodes,
    ).toEqual(['502', '501']);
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

  it('skips a code another category took, and suggests none after a code without a number', async () => {
    const owner = t.owner();
    const snacks = await owner.productCategories.create({ name: 'Snacks' });
    const sweets = await owner.productCategories.create({ name: 'Sweets' });
    const gifts = await owner.productCategories.create({ name: 'Gifts' });

    await owner.products.create({
      kind: 'goods',
      name: 'Chips',
      code: 'S-1',
      categoryId: snacks.id,
    });
    // Codes are unique whatever the case, so `s-2` takes `S-2`.
    await owner.products.create({ kind: 'goods', name: 'Gum', code: 's-2', categoryId: sweets.id });
    await owner.products.create({ kind: 'goods', name: 'Bar', code: 'S-3' });
    expect(await owner.products.nextCode({ categoryId: snacks.id })).toEqual({ code: 'S-4' });

    await owner.products.create({ kind: 'goods', name: 'Box', code: 'GIFT', categoryId: gifts.id });
    expect(await owner.products.nextCode({ categoryId: gifts.id })).toEqual({ code: null });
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
