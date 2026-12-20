import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('stock moves', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const ids = { latte: '', tea: '', ub: '', sales: '' };

  /** The balance of one product in UB/Sales as `remainder/cost/soonIn/soonOut`. */
  const balance = async (productId: string) => {
    const { data } = await t.owner().productInventories.list({
      productIds: productId,
      branchId: ids.ub,
      departmentId: ids.sales,
    });

    return data.map((row) => `${row.remainder}/${row.cost}/${row.soonIn}/${row.soonOut}`);
  };

  const place = () => ({ branchId: ids.ub, departmentId: ids.sales });

  it("moves stock by a document's lines and replaces them when it changes", async () => {
    const owner = t.owner();

    ids.latte = (await owner.products.create({ kind: 'goods', name: 'Latte' })).id;
    ids.tea = (await owner.products.create({ kind: 'goods', name: 'Tea' })).id;
    ids.ub = (await owner.units.create({ kind: 'branch', name: 'Ulaanbaatar' })).id;
    ids.sales = (await owner.units.create({ kind: 'department', name: 'Sales' })).id;

    const hr = t.hr();

    // A receipt: two lines of one product add up.
    const received = await hr.stockMoves.replace({
      docType: 'receipt',
      docId: 'r1',
      version: 1,
      lines: [
        { productId: ids.latte, ...place(), count: 6, cost: 600 },
        { productId: ids.latte, ...place(), count: 4, cost: 400 },
        { productId: ids.tea, ...place(), count: 3 },
      ],
    });

    expect(received.result).toBe('applied');
    expect(await balance(ids.latte)).toEqual(['10/1000/0/0']);
    expect(await balance(ids.tea)).toEqual(['3/0/0/0']);

    // Edited: only the difference reaches the balance; tea is gone from it.
    await hr.stockMoves.replace({
      docType: 'receipt',
      docId: 'r1',
      version: 2,
      lines: [{ productId: ids.latte, ...place(), count: 8, cost: 800 }],
    });

    expect(await balance(ids.latte)).toEqual(['8/800/0/0']);
    expect(await balance(ids.tea)).toEqual(['0/0/0/0']);

    // Direct writes and documents share the balance.
    await hr.productInventories.increase({
      ...place(),
      items: [{ productId: ids.latte, diffCount: 2 }],
    });

    expect(await balance(ids.latte)).toEqual(['10/800/0/0']);

    // Cancelled: no lines takes the document's moves back out.
    await hr.stockMoves.replace({ docType: 'receipt', docId: 'r1', version: 3, lines: [] });

    expect(await balance(ids.latte)).toEqual(['2/0/0/0']);
  });

  it('takes a retried version once and skips an older one', async () => {
    const hr = t.hr();

    const sale = {
      docType: 'order',
      docId: 'o1',
      lines: [{ productId: ids.latte, ...place(), count: -1 }],
    };

    expect((await hr.stockMoves.replace({ ...sale, version: 5 })).result).toBe('applied');
    expect((await hr.stockMoves.replace({ ...sale, version: 5 })).result).toBe('unchanged');
    expect(await balance(ids.latte)).toEqual(['1/0/0/0']);

    // A late call from before the sale never undoes it.
    expect((await hr.stockMoves.replace({ ...sale, version: 4, lines: [] })).result).toBe('stale');
    expect(await balance(ids.latte)).toEqual(['1/0/0/0']);
  });

  it('refuses a document that would take a place below 0, writing nothing', async () => {
    const hr = t.hr();

    // Two tills sell the last latte at once: one sale goes through.
    const sales = await Promise.allSettled(
      ['till-1', 'till-2'].map((docId) =>
        hr.stockMoves.replace({
          docType: 'order',
          docId,
          version: 1,
          requireStock: true,
          lines: [{ productId: ids.latte, ...place(), count: -1 }],
        }),
      ),
    );

    expect(sales.filter((sale) => sale.status === 'fulfilled')).toHaveLength(1);

    const refused = sales.find((sale) => sale.status === 'rejected');

    expect(refused?.reason).toMatchObject({
      status: 409,
      code: 'INSUFFICIENT_STOCK',
      data: { productId: ids.latte, branchId: ids.ub, departmentId: ids.sales, remainder: 0 },
    });
    expect(await balance(ids.latte)).toEqual(['0/0/0/0']);

    // Without requireStock it may go below 0, as a sale already made must count.
    await hr.stockMoves.replace({
      docType: 'order',
      docId: 'offline-1',
      version: 1,
      lines: [{ productId: ids.latte, ...place(), count: -2 }],
    });

    expect(await balance(ids.latte)).toEqual(['-2/0/0/0']);
  });

  it('lists the moves behind a balance, with their document', async () => {
    const { data } = await t.owner().stockMoves.list({ productId: ids.latte, docType: 'order' });

    const moves = data.map((move) => `${move.source}:${move.docId}:${move.count}`);

    expect(moves).toHaveLength(3);
    expect(moves).toEqual(
      expect.arrayContaining(['hr:o1:-1', 'hr:offline-1:-2', expect.stringMatching(/^hr:till-/)]),
    );
    expect(data[0]).toMatchObject({ branchId: ids.ub, departmentId: ids.sales, version: 1 });

    // Another organisation sees none of them.
    expect((await t.other().stockMoves.list({ productId: ids.latte })).data).toEqual([]);
  });

  it('refuses an unknown product and a member writing moves', async () => {
    await expect(
      t.hr().stockMoves.replace({
        docType: 'receipt',
        docId: 'r9',
        version: 1,
        lines: [{ productId: 'missing', count: 1 }],
      }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_PRODUCT' });

    await expect(
      t.owner().stockMoves.replace({ docType: 'receipt', docId: 'r9', version: 1, lines: [] }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('announces each changed place as core.stock.changed', async () => {
    const page = await t.owner().events.list({ type: 'core.stock.changed', limit: 100 });

    const receipt = page.data.find((event) => event.payload.docId === 'r1');

    expect(receipt?.payload).toMatchObject({
      source: 'hr',
      docType: 'receipt',
      branchId: ids.ub,
      departmentId: ids.sales,
    });

    // A direct write is a document of its own.
    expect(page.data.some((event) => event.payload.docType === 'inventoryIncrease')).toBe(true);
  });
});
