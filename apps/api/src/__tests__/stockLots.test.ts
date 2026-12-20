import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('stock lots, shelves and reservations', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const ids = { pill: '', phone: '', soap: '', ub: '', store: '', shelfA: '', shelfB: '' };

  const place = () => ({ branchId: ids.ub, departmentId: ids.store });

  /** What each lot of the product holds, as `number:count`, the soonest expiry first. */
  const lots = async (productId: string) =>
    (await t.owner().stockMoves.balances({ productIds: productId })).data.map(
      (row) => `${row.lotNumber ?? '-'}@${row.locationName ?? '-'}:${row.count}`,
    );

  it('takes the lots that expire first, skipping expired ones', async () => {
    const owner = t.owner();

    ids.pill = (
      await owner.products.create({ kind: 'goods', name: 'Paracetamol', stockTracking: 'lot' })
    ).id;
    ids.ub = (await owner.units.create({ kind: 'branch', name: 'Ulaanbaatar' })).id;
    ids.store = (await owner.units.create({ kind: 'department', name: 'Pharmacy' })).id;

    const hr = t.hr();

    await hr.stockMoves.replace({
      docType: 'receipt',
      docId: 'r1',
      version: 1,
      lines: [
        { productId: ids.pill, ...place(), count: 5, lotNumber: 'B', expiresOn: '2099-09-30' },
        { productId: ids.pill, ...place(), count: 3, lotNumber: 'A', expiresOn: '2099-03-31' },
        { productId: ids.pill, ...place(), count: 2, lotNumber: 'OLD', expiresOn: '2020-01-31' },
      ],
    });

    // A sale naming no lot takes A first, then B; the expired lot stays.
    const sale = await hr.stockMoves.replace({
      docType: 'order',
      docId: 'o1',
      version: 1,
      requireStock: true,
      lines: [{ productId: ids.pill, ...place(), count: -4 }],
    });

    expect(sale.moves.map((move) => `${move.lotNumber}:${move.count}`)).toEqual(['A:-3', 'B:-1']);
    expect(await lots(ids.pill)).toEqual(['OLD@-:2', 'B@-:4']);

    // The same order sent again picks the same lots.
    const again = await hr.stockMoves.replace({
      docType: 'order',
      docId: 'o1',
      version: 2,
      requireStock: true,
      lines: [{ productId: ids.pill, ...place(), count: -4 }],
    });

    expect(again.moves.map((move) => `${move.lotNumber}:${move.count}`)).toEqual(['A:-3', 'B:-1']);

    // Asking for more than the unexpired lots hold is refused.
    await expect(
      hr.stockMoves.replace({
        docType: 'order',
        docId: 'o2',
        version: 1,
        requireStock: true,
        lines: [{ productId: ids.pill, ...place(), count: -5 }],
      }),
    ).rejects.toMatchObject({ status: 409, code: 'INSUFFICIENT_STOCK' });

    // A lot listed with its stock; its expiry can be fixed.
    const listed = await t.owner().stockLots.list({ productId: ids.pill, inStock: true });

    expect(listed.data.map((lot) => `${lot.number}:${lot.count}`).toSorted()).toEqual([
      'B:4',
      'OLD:2',
    ]);

    const old = listed.data.find((lot) => lot.number === 'OLD');
    const fixed = await t.owner().stockLots.update({ id: old?.id ?? '', expiresOn: '2099-01-31' });

    expect(fixed).toMatchObject({ number: 'OLD', expiresOn: '2099-01-31', count: 2 });
  });

  it('keeps a reservation for its order, and lets that order turn it into a sale', async () => {
    const owner = t.owner();
    const hr = t.hr();

    ids.soap = (await owner.products.create({ kind: 'goods', name: 'Soap' })).id;

    await hr.productInventories.set({ ...place(), items: [{ productId: ids.soap, remainder: 3 }] });

    // An unpaid online order reserves 2.
    await hr.stockMoves.replace({
      docType: 'order',
      docId: 'web-1',
      version: 1,
      requireStock: true,
      lines: [{ productId: ids.soap, ...place(), soonOut: 2 }],
    });

    // The till may sell only the 1 nobody reserved.
    await expect(
      hr.stockMoves.replace({
        docType: 'order',
        docId: 'till-1',
        version: 1,
        requireStock: true,
        lines: [{ productId: ids.soap, ...place(), count: -2 }],
      }),
    ).rejects.toMatchObject({ status: 409, data: { remainder: 1 } });

    await hr.stockMoves.replace({
      docType: 'order',
      docId: 'till-1',
      version: 2,
      requireStock: true,
      lines: [{ productId: ids.soap, ...place(), count: -1 }],
    });

    // Paid: the reservation becomes the sale, though nothing is left over.
    const paid = await hr.stockMoves.replace({
      docType: 'order',
      docId: 'web-1',
      version: 2,
      requireStock: true,
      lines: [{ productId: ids.soap, ...place(), count: -2 }],
    });

    expect(paid.data[0]).toMatchObject({ remainder: 0, soonOut: 0 });

    // Every balance is its moves: the set is a document too.
    const { data } = await owner.stockMoves.totals({ productIds: ids.soap });

    expect(data).toEqual([expect.objectContaining({ count: 0, soonOut: 0 })]);

    const set = await owner.stockMoves.list({ productId: ids.soap, docType: 'inventorySet' });

    expect(set.data.map((move) => move.count)).toEqual([3]);
  });

  it('keeps a serial number in stock once', async () => {
    const hr = t.hr();

    ids.phone = (
      await t.owner().products.create({ kind: 'goods', name: 'Phone', stockTracking: 'serial' })
    ).id;

    await hr.stockMoves.replace({
      docType: 'receipt',
      docId: 'phones-1',
      version: 1,
      lines: [{ productId: ids.phone, ...place(), count: 1, lotNumber: 'IMEI-1' }],
    });

    await expect(
      hr.stockMoves.replace({
        docType: 'receipt',
        docId: 'phones-2',
        version: 1,
        lines: [{ productId: ids.phone, ...place(), count: 1, lotNumber: 'IMEI-1' }],
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'SERIAL_IN_STOCK',
      data: { productId: ids.phone, number: 'IMEI-1' },
    });

    // Sold, it may come back (a return).
    await hr.stockMoves.replace({
      docType: 'order',
      docId: 'phone-sale',
      version: 1,
      lines: [{ productId: ids.phone, ...place(), count: -1, lotNumber: 'IMEI-1' }],
    });
    await hr.stockMoves.replace({
      docType: 'return',
      docId: 'phone-return',
      version: 1,
      lines: [{ productId: ids.phone, ...place(), count: 1, lotNumber: 'IMEI-1' }],
    });

    expect(await lots(ids.phone)).toEqual(['IMEI-1@-:1']);
  });

  it('moves goods on shelves, and takes from them when a sale names none', async () => {
    const owner = t.owner();
    const hr = t.hr();

    ids.shelfA = (await owner.stockLocations.create({ ...place(), name: 'A1', code: 'A-1' })).id;
    ids.shelfB = (await owner.stockLocations.create({ ...place(), name: 'B1' })).id;

    await expect(owner.stockLocations.create({ ...place(), name: 'A1' })).rejects.toMatchObject({
      status: 409,
      code: 'TAKEN',
      data: { field: 'name' },
    });

    const tea = (await owner.products.create({ kind: 'goods', name: 'Tea' })).id;

    await hr.stockMoves.replace({
      docType: 'receipt',
      docId: 'tea-1',
      version: 1,
      lines: [
        { productId: tea, ...place(), locationId: ids.shelfA, count: 2 },
        { productId: tea, ...place(), locationId: ids.shelfB, count: 5 },
      ],
    });

    const sale = await hr.stockMoves.replace({
      docType: 'order',
      docId: 'tea-sale',
      version: 1,
      requireStock: true,
      lines: [{ productId: tea, ...place(), count: -3 }],
    });

    expect(
      sale.moves.map((move) => `${move.locationId === ids.shelfA ? 'A' : 'B'}:${move.count}`),
    ).toEqual(['A:-2', 'B:-1']);
    expect(await lots(tea)).toEqual(['-@B1:4']);

    // A shelf of another place is refused; a shelf with stock stays.
    await expect(
      hr.stockMoves.replace({
        docType: 'receipt',
        docId: 'tea-2',
        version: 1,
        lines: [{ productId: tea, branchId: ids.ub, locationId: ids.shelfA, count: 1 }],
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_REFERENCE',
      data: { field: 'locationId' },
    });

    await expect(owner.stockLocations.archive({ id: ids.shelfB })).rejects.toMatchObject({
      status: 409,
      code: 'LOCATION_IN_USE',
    });

    const archived = await owner.stockLocations.archive({ id: ids.shelfA });

    expect(archived.archivedAt).not.toBeNull();
    expect((await owner.stockLocations.list({})).data.map((row) => row.name)).toEqual(['B1']);
  });

  it('sums moves as of a day and by plugin', async () => {
    const owner = t.owner();
    const hr = t.hr();
    const rice = (await owner.products.create({ kind: 'goods', name: 'Rice' })).id;

    await hr.stockMoves.replace({
      docType: 'receipt',
      docId: 'rice-1',
      version: 1,
      date: '2026-01-10T00:00:00Z',
      lines: [{ productId: rice, ...place(), count: 10, cost: 1000 }],
    });
    await hr.stockMoves.replace({
      docType: 'order',
      docId: 'rice-2',
      version: 1,
      date: '2026-02-10T00:00:00Z',
      lines: [{ productId: rice, ...place(), count: -4 }],
    });

    const asOf = await owner.stockMoves.totals({ productIds: rice, asOf: '2026-01-31T00:00:00Z' });
    const now = await owner.stockMoves.totals({ productIds: rice });
    const others = await owner.stockMoves.totals({ productIds: rice, exceptSource: 'hr' });

    expect(asOf.data).toEqual([expect.objectContaining({ count: 10, cost: 1000 })]);
    expect(now.data).toEqual([expect.objectContaining({ count: 6 })]);
    expect(others.data).toEqual([]);

    // Another organisation sees none of it.
    expect((await t.other().stockMoves.totals({ productIds: rice })).data).toEqual([]);
    expect((await t.other().stockLots.list({})).data).toEqual([]);
  });
});
