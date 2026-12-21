import type { StockMoveLine } from '@erxes/core-contract';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

// A shop that sold with one warehouse, then moved its stock to a branch: what a document took at
// the empty place it may give back there, and nothing else comes in.
describe('giving goods back at the empty place', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const ids = { tea: '', pill: '', ub: '' };

  const send = (docType: string, docId: string, version: number, lines: StockMoveLine[]) =>
    t.hr().stockMoves.replace({ docType, docId, version, lines });

  /** What the empty place holds of a product, and what it expects. */
  const empty = async (productId: string) => {
    const { data } = await t
      .owner()
      .productInventories.list({ productIds: productId, branchId: '_', departmentId: '_' });

    return data.map((row) => [row.remainder, row.soonIn ?? 0, row.soonOut ?? 0]);
  };

  const refused = { status: 409, code: 'EMPTY_STOCK_PLACE' };

  beforeAll(async () => {
    const owner = t.owner();

    ids.tea = (await owner.products.create({ kind: 'goods', name: 'Tea' })).id;
    ids.pill = (
      await owner.products.create({ kind: 'goods', name: 'Paracetamol', stockTracking: 'lot' })
    ).id;
    ids.ub = (await owner.units.create({ kind: 'branch', name: 'Ulaanbaatar' })).id;

    // Stock from before: 10 of tea, and 10 of pills in two lots, all in the one warehouse.
    await t.hr().productInventories.set({ items: [{ productId: ids.tea, remainder: 10 }] });
    await send('receipt', 'pills', 1, [
      { productId: ids.pill, count: 4, lotNumber: 'A', expiresOn: '2099-03-31' },
      { productId: ids.pill, count: 6, lotNumber: 'B', expiresOn: '2099-09-30' },
    ]);
  });

  it('takes back a cancelled sale, a lowered one and a refund in the same document', async () => {
    await send('order', 'o-1', 1, [{ productId: ids.tea, count: -1 }]);
    await send('order', 'o-2', 1, [{ productId: ids.tea, count: -3 }]);
    await send('transfer', 't-1', 1, [
      { productId: ids.tea, count: -6 },
      { productId: ids.tea, branchId: ids.ub, count: 6 },
    ]);

    expect(await empty(ids.tea)).toEqual([[0, 0, 0]]);

    // Cancelled whole; lowered from 3 to 1; then sold and refunded lines side by side.
    await send('order', 'o-1', 2, []);
    expect(await empty(ids.tea)).toEqual([[1, 0, 0]]);

    await send('order', 'o-2', 2, [{ productId: ids.tea, count: -1 }]);
    expect(await empty(ids.tea)).toEqual([[3, 0, 0]]);

    await send('order', 'o-2', 3, [
      { productId: ids.tea, count: -1 },
      { productId: ids.tea, count: 1 },
    ]);
    expect(await empty(ids.tea)).toEqual([[4, 0, 0]]);
  });

  it('refuses a document whose own lines bring goods in, though it took some before', async () => {
    await send('order', 'o-3', 1, [{ productId: ids.tea, count: -2 }]);

    // More back than it took, on its way back, or one product back and another in.
    await expect(send('order', 'o-3', 2, [{ productId: ids.tea, count: 1 }])).rejects.toMatchObject(
      refused,
    );
    await expect(
      send('order', 'o-3', 2, [
        { productId: ids.tea, count: -2 },
        { productId: ids.tea, soonIn: 1 },
      ]),
    ).rejects.toMatchObject(refused);
    await expect(
      send('order', 'o-3', 2, [{ productId: ids.pill, count: 1, lotNumber: 'A' }]),
    ).rejects.toMatchObject(refused);

    // A return under its own document brings goods in, whatever another document took.
    await expect(
      send('return', 'o-3', 1, [{ productId: ids.tea, count: 1 }]),
    ).rejects.toMatchObject(refused);

    // Nothing of the refused ones stayed; the sale itself still cancels.
    expect(await empty(ids.tea)).toEqual([[2, 0, 0]]);
    await send('order', 'o-3', 2, []);
    expect(await empty(ids.tea)).toEqual([[4, 0, 0]]);
  });

  it('gives a reservation back, and goods to the lots they came from', async () => {
    await send('order', 'web-1', 1, [{ productId: ids.pill, soonOut: 2 }]);
    await send('order', 'web-1', 2, [{ productId: ids.pill, count: -5 }]);
    await send('order', 'web-1', 3, [{ productId: ids.pill, count: -4 }]);

    const lots = async () =>
      (await t.owner().stockMoves.balances({ productIds: ids.pill, branchId: '_' })).data.map(
        (row) => `${row.lotNumber ?? '-'}:${row.count}`,
      );

    expect(await lots()).toEqual(['B:6']);

    // The sale swaps to the other lot, then is cancelled.
    await send('order', 'web-1', 4, [{ productId: ids.pill, count: -4, lotNumber: 'B' }]);
    expect(await lots()).toEqual(['A:4', 'B:2']);

    await send('order', 'web-1', 5, []);
    expect(await lots()).toEqual(['A:4', 'B:6']);
    expect(await empty(ids.pill)).toEqual([[10, 0, 0]]);

    // Goods on the way a document took off, it may put back; no more than that.
    await send('delivery', 'd-1', 1, [{ productId: ids.pill, soonIn: -2 }]);
    await send('delivery', 'd-1', 2, []);
    await expect(
      send('delivery', 'd-1', 3, [{ productId: ids.pill, soonIn: 1 }]),
    ).rejects.toMatchObject(refused);
    expect(await empty(ids.pill)).toEqual([[10, 0, 0]]);
  });
});
