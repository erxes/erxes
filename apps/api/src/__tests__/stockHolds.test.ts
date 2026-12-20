import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('lots on hold', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const ids = { ub: '', store: '', vaccine: '' };

  const place = () => ({ branchId: ids.ub, departmentId: ids.store });

  const lotNamed = async (number: string) => {
    const listed = await t.owner().stockLots.list({ productId: ids.vaccine });
    const lot = listed.data.find((row) => row.number === number);

    if (!lot) throw new Error(`no lot ${number}`);

    return lot;
  };

  it('keeps a held lot on hand but out of sale, until it is released', async () => {
    const owner = t.owner();
    const hr = t.hr();

    ids.ub = (await owner.units.create({ kind: 'branch', name: 'Ulaanbaatar' })).id;
    ids.store = (await owner.units.create({ kind: 'department', name: 'Clinic' })).id;
    ids.vaccine = (
      await owner.products.create({ kind: 'goods', name: 'Vaccine', stockTracking: 'lot' })
    ).id;

    await hr.stockMoves.replace({
      docType: 'receipt',
      docId: 'vac-1',
      version: 1,
      lines: [
        {
          productId: ids.vaccine,
          ...place(),
          count: 4,
          lotNumber: 'SOON',
          expiresOn: '2099-01-31',
        },
        {
          productId: ids.vaccine,
          ...place(),
          count: 6,
          lotNumber: 'LATE',
          expiresOn: '2099-12-31',
        },
        {
          productId: ids.vaccine,
          ...place(),
          count: 3,
          lotNumber: 'GONE',
          expiresOn: '2020-01-31',
        },
      ],
    });

    // The supplier recalls the lot that expires first.
    const soon = await lotNamed('SOON');
    const held = await owner.stockLots.update({ id: soon.id, holdReason: '  Supplier recall  ' });

    expect(held).toMatchObject({ number: 'SOON', holdReason: 'Supplier recall', count: 4 });
    expect(held.heldAt).toEqual(expect.any(String));

    // Holding it again keeps when it was first held.
    const again = await owner.stockLots.update({ id: soon.id, holdReason: 'Recall #12' });

    expect(again).toMatchObject({ heldAt: held.heldAt, holdReason: 'Recall #12' });

    const onHold = await owner.stockLots.list({ held: true });

    expect(onHold.data.map((lot) => lot.number)).toEqual(['SOON']);

    // On hand still counts it; held and expired are apart, and neither is for sale.
    expect(
      (await owner.productInventories.list({ productIds: ids.vaccine, ...place() })).data,
    ).toEqual([expect.objectContaining({ remainder: 13, expired: 3, held: 4 })]);
    expect((await owner.productInventories.remainders({ ids: ids.vaccine })).data).toEqual([
      expect.objectContaining({ remainder: 13, expired: 3, held: 4 }),
    ]);
    expect((await owner.productInventories.stock({ ids: ids.vaccine })).data).toEqual([
      expect.objectContaining({ remainder: 6 }),
    ]);

    // A sale naming no lot passes the held one by, and may not take more than the rest.
    const sale = await hr.stockMoves.replace({
      docType: 'order',
      docId: 'vac-sale',
      version: 1,
      requireStock: true,
      lines: [{ productId: ids.vaccine, ...place(), count: -2 }],
    });

    expect(sale.moves.map((move) => `${move.lotNumber}:${move.count}`)).toEqual(['LATE:-2']);

    await expect(
      hr.stockMoves.replace({
        docType: 'order',
        docId: 'vac-big',
        version: 1,
        requireStock: true,
        lines: [{ productId: ids.vaccine, ...place(), count: -5 }],
      }),
    ).rejects.toMatchObject({ status: 409, code: 'INSUFFICIENT_STOCK', data: { remainder: 4 } });

    // A document that names the held lot still moves it: one goes back to the supplier.
    await hr.stockMoves.replace({
      docType: 'supplierReturn',
      docId: 'vac-back',
      version: 1,
      lines: [{ productId: ids.vaccine, ...place(), count: -1, lotNumber: 'SOON' }],
    });

    // Released, the lot sells again and is picked first.
    const released = await owner.stockLots.update({ id: soon.id, holdReason: null });

    expect(released).toMatchObject({ heldAt: null, holdReason: null, count: 3 });
    expect((await owner.stockLots.list({ held: true })).data).toEqual([]);

    const later = await hr.stockMoves.replace({
      docType: 'order',
      docId: 'vac-later',
      version: 1,
      requireStock: true,
      lines: [{ productId: ids.vaccine, ...place(), count: -1 }],
    });

    expect(later.moves.map((move) => `${move.lotNumber}:${move.count}`)).toEqual(['SOON:-1']);
  });

  it('counts an expired lot on hold as held only', async () => {
    const gone = await lotNamed('GONE');

    await t.owner().stockLots.update({ id: gone.id, holdReason: 'Quarantine' });

    expect(
      (await t.owner().productInventories.list({ productIds: ids.vaccine, ...place() })).data,
    ).toEqual([expect.objectContaining({ remainder: 9, expired: 0, held: 3 })]);
  });

  it("lists a lot's history: every document that moved it", async () => {
    const soon = await lotNamed('SOON');
    const history = await t.owner().stockMoves.list({ lotId: soon.id });

    expect(history.data.map((move) => `${move.docId}:${move.count}`).toSorted()).toEqual([
      'vac-1:4',
      'vac-back:-1',
      'vac-later:-1',
    ]);
  });

  it("keeps another organisation's lots out of reach", async () => {
    const soon = await lotNamed('SOON');

    await expect(
      t.other().stockLots.update({ id: soon.id, holdReason: 'Not ours' }),
    ).rejects.toMatchObject({ status: 404 });
    expect((await t.other().stockLots.list({ held: true })).data).toEqual([]);
  });
});
