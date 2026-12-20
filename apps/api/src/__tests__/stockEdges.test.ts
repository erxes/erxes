import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('stock at its edges', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const ids = { ub: '', store: '' };

  const place = () => ({ branchId: ids.ub, departmentId: ids.store });

  const goods = async (name: string, stockTracking: 'none' | 'lot' | 'serial' = 'none') =>
    (await t.owner().products.create({ kind: 'goods', name, stockTracking })).id;

  it('sells the last 0.2 of 0.3 after 0.1, and leaves exactly none', async () => {
    const owner = t.owner();
    const hr = t.hr();

    ids.ub = (await owner.units.create({ kind: 'branch', name: 'Ulaanbaatar' })).id;
    ids.store = (await owner.units.create({ kind: 'department', name: 'Grocery' })).id;

    const rice = await goods('Rice');
    const line = (count: number) => [{ productId: rice, ...place(), count }];

    await hr.stockMoves.replace({ docType: 'receipt', docId: 'r', version: 1, lines: line(0.3) });
    await hr.stockMoves.replace({
      docType: 'order',
      docId: 'a',
      version: 1,
      requireStock: true,
      lines: line(-0.1),
    });
    await hr.stockMoves.replace({
      docType: 'order',
      docId: 'b',
      version: 1,
      requireStock: true,
      lines: line(-0.2),
    });

    expect((await owner.productInventories.list({ productIds: rice, ...place() })).data).toEqual([
      expect.objectContaining({ remainder: 0 }),
    ]);
    // Nothing is left on the place's shelves either, so the place can close.
    expect((await owner.stockMoves.balances({ productIds: rice })).data).toEqual([]);
  });

  it('keeps the lots an edited order took, though a lot that expires sooner came in since', async () => {
    const hr = t.hr();
    const pill = await goods('Pill', 'lot');

    await hr.stockMoves.replace({
      docType: 'receipt',
      docId: 'pill-1',
      version: 1,
      lines: [{ productId: pill, ...place(), count: 10, lotNumber: 'L1', expiresOn: '2099-06-30' }],
    });

    const order = (version: number, lines: { productId: string; count: number }[]) =>
      hr.stockMoves.replace({
        docType: 'order',
        docId: 'pill-order',
        version,
        lines: lines.map((row) => ({ ...row, ...place() })),
      });

    await order(1, [{ productId: pill, count: -2 }]);
    await hr.stockMoves.replace({
      docType: 'receipt',
      docId: 'pill-2',
      version: 1,
      lines: [{ productId: pill, ...place(), count: 10, lotNumber: 'L0', expiresOn: '2099-01-31' }],
    });

    // A second line, the first unchanged: the 2 still come from L1, the 1 more from L0.
    const rice = await goods('Rice bag');

    const edited = await order(2, [
      { productId: pill, count: -3 },
      { productId: rice, count: -1 },
    ]);

    expect(
      edited.moves
        .filter((move) => move.productId === pill)
        .map((move) => `${move.lotNumber}:${move.count}`)
        .toSorted(),
    ).toEqual(['L0:-1', 'L1:-2']);
  });

  it('writes off an expired lot on a shelf by its number, and keeps its date', async () => {
    const owner = t.owner();
    const hr = t.hr();
    const syrup = await goods('Syrup', 'lot');
    const shelf = (await owner.stockLocations.create({ ...place(), name: 'S1' })).id;

    await hr.stockMoves.replace({
      docType: 'receipt',
      docId: 'syrup-in',
      version: 1,
      lines: [
        {
          productId: syrup,
          ...place(),
          locationId: shelf,
          count: 5,
          lotNumber: 'OLD',
          expiresOn: '2020-01-31',
        },
      ],
    });

    // A later line names another date: the lot keeps the one it came in with.
    await hr.stockMoves.replace({
      docType: 'writeOff',
      docId: 'syrup-out',
      version: 1,
      requireStock: true,
      lines: [
        { productId: syrup, ...place(), count: -5, lotNumber: 'OLD', expiresOn: '2099-01-31' },
      ],
    });

    expect((await owner.stockMoves.balances({ productIds: syrup })).data).toEqual([]);
    expect((await owner.productInventories.list({ productIds: syrup })).data).toEqual([
      expect.objectContaining({ remainder: 0, expired: 0 }),
    ]);
    expect((await owner.stockLots.list({ productId: syrup })).data).toEqual([
      expect.objectContaining({ number: 'OLD', expiresOn: '2020-01-31' }),
    ]);
  });

  it('counts expired stock at a place named with `_` for no department', async () => {
    const owner = t.owner();
    const hr = t.hr();
    const milk = await goods('Milk', 'lot');

    await hr.stockMoves.replace({
      docType: 'receipt',
      docId: 'milk-in',
      version: 1,
      lines: [
        {
          productId: milk,
          branchId: ids.ub,
          count: 4,
          lotNumber: 'M1',
          expiresOn: '2020-01-31',
        },
      ],
    });

    expect(
      (
        await owner.productInventories.remainders({
          ids: milk,
          branchId: ids.ub,
          departmentId: '_',
        })
      ).data,
    ).toEqual([expect.objectContaining({ remainder: 4, expired: 4 })]);
  });

  it('takes a serial-tracked product in whole, each unit with its number', async () => {
    const hr = t.hr();
    const phone = await goods('Phone', 'serial');

    const receive = (line: { count: number; lotNumber?: string }) =>
      hr.stockMoves.replace({
        docType: 'receipt',
        docId: `phone-${line.count}-${line.lotNumber ?? ''}`,
        version: 1,
        lines: [{ productId: phone, ...place(), ...line }],
      });

    await expect(receive({ count: 1 })).rejects.toMatchObject({
      status: 400,
      code: 'SERIAL_NUMBER_REQUIRED',
    });
    await expect(receive({ count: 0.5, lotNumber: 'SN-1' })).rejects.toMatchObject({
      code: 'SERIAL_NUMBER_REQUIRED',
    });
    await expect(receive({ count: 1, lotNumber: 'SN-1' })).resolves.toMatchObject({
      result: 'applied',
    });
  });

  it('brings no goods to an archived shelf, but lets them leave it', async () => {
    const owner = t.owner();
    const hr = t.hr();
    const soap = await goods('Soap');
    const shelf = (await owner.stockLocations.create({ ...place(), name: 'Old shelf' })).id;

    const onShelf = (docId: string, count: number) =>
      hr.stockMoves.replace({
        docType: 'move',
        docId,
        version: 1,
        lines: [{ productId: soap, ...place(), locationId: shelf, count }],
      });

    await onShelf('soap-in', 2);
    await onShelf('soap-out', -2);
    await owner.stockLocations.archive({ id: shelf });

    await expect(onShelf('soap-again', 1)).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_REFERENCE',
    });
  });

  it('announces a lot whose last day of sale changed, where it is', async () => {
    const owner = t.owner();
    const hr = t.hr();
    const tea = await goods('Tea', 'lot');

    await hr.stockMoves.replace({
      docType: 'receipt',
      docId: 'tea-in',
      version: 1,
      lines: [{ productId: tea, ...place(), count: 3, lotNumber: 'T1', expiresOn: '2099-01-31' }],
    });

    const [lot] = (await owner.stockLots.list({ productId: tea })).data;

    await owner.stockLots.update({ id: lot?.id ?? '', expiresOn: '2020-01-31' });

    const page = await owner.events.list({ type: 'core.stock.changed', limit: 100 });

    expect(page.data.map((event) => event.payload)).toContainEqual(
      expect.objectContaining({ productIds: [tea], docType: 'stock_lot', docId: lot?.id }),
    );
  });
});
