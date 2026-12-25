import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

const SHEET = {
  style: 'image',
  paper: 'sheet',
  widthMm: 58,
  heightMm: 40,
  sheetColumns: 3,
  sheetRows: 7,
  sheetMarginTopMm: 15.1,
  sheetMarginSideMm: 7.2,
  sheetColumnGapMm: 2.5,
  sheetRowGapMm: 0,
  showName: true,
  showPrice: true,
  showCode: false,
} as const;

describe('product labels', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  it('lists a label per product, an item with variants as its variants', async () => {
    const owner = t.owner();
    const mug = await owner.products.create({ kind: 'goods', name: 'Mug', barcodes: ['1', '2'] });
    const shirt = await owner.products.create({ kind: 'goods', name: 'Shirt', code: 'S' });

    const variant = (code: string, size: string) =>
      owner.products.create({
        kind: 'goods',
        name: 'Shirt',
        code,
        parentId: shirt.id,
        variantOptions: { Size: size },
        barcodes: [`9${code}`],
      });

    const large = await variant('S-2', 'L');
    const medium = await variant('S-1', 'M');
    const old = await variant('S-0', 'XS');

    await owner.products.archive({ id: old.id });

    // The variant is asked for twice, by itself and by its item, and prints once.
    const { data } = await owner.productLabels.list({ ids: [shirt.id, mug.id, large.id] });

    expect(data.map((label) => label.id)).toEqual([medium.id, large.id, mug.id]);
    expect(data[0]).toMatchObject({
      name: 'Shirt',
      code: 'S-1',
      variantOptions: { Size: 'M' },
      barcodes: ['9S-1'],
      imageId: null,
    });
    expect(data[2]?.barcodes).toEqual(['1', '2']);

    // An item with a barcode of its own has a label too, before its variants'.
    await owner.products.update({ id: shirt.id, barcodes: ['77'] });

    const own = await owner.productLabels.list({ ids: [shirt.id] });

    expect(own.data.map((label) => label.id)).toEqual([shirt.id, medium.id, large.id]);
    expect((await t.other().productLabels.list({ ids: [shirt.id, mug.id] })).data).toEqual([]);
  });

  it('starts from the defaults and keeps what a manager saves, per organisation', async () => {
    const first = await t.owner().productLabels.settings();

    expect(first).toMatchObject({ style: 'barcode', paper: 'roll', widthMm: 40, heightMm: 30 });
    expect(await t.owner().productLabels.saveSettings(SHEET)).toEqual(SHEET);
    expect(await t.owner().productLabels.saveSettings({ ...SHEET, sheetRows: 8 })).toMatchObject({
      sheetRows: 8,
    });
    expect(await t.owner().productLabels.settings()).toEqual({ ...SHEET, sheetRows: 8 });
    expect(await t.other().productLabels.settings()).toEqual(first);
  });

  it('refuses a sheet whose stickers don’t fit', async () => {
    await expect(
      t.owner().productLabels.saveSettings({ ...SHEET, sheetMarginSideMm: 90 }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_INPUT' });
  });
});
