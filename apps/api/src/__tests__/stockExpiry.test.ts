import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('expired lots', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const ids = { ub: '', store: '' };

  const place = () => ({ branchId: ids.ub, departmentId: ids.store });

  it('counts expired lots as on hand but never for sale', async () => {
    const owner = t.owner();
    const hr = t.hr();

    ids.ub = (await owner.units.create({ kind: 'branch', name: 'Ulaanbaatar' })).id;
    ids.store = (await owner.units.create({ kind: 'department', name: 'Pharmacy' })).id;

    const syrup = (
      await owner.products.create({ kind: 'goods', name: 'Syrup', stockTracking: 'lot' })
    ).id;

    await hr.stockMoves.replace({
      docType: 'receipt',
      docId: 'syrup-1',
      version: 1,
      lines: [
        { productId: syrup, ...place(), count: 5, lotNumber: 'NEW', expiresOn: '2099-01-31' },
        { productId: syrup, ...place(), count: 15, lotNumber: 'OLD', expiresOn: '2020-01-31' },
      ],
    });

    const listed = await owner.productInventories.list({ productIds: syrup, ...place() });

    expect(listed.data).toEqual([expect.objectContaining({ remainder: 20, expired: 15 })]);

    const remainders = await owner.productInventories.remainders({ ids: syrup, ...place() });
    const everywhere = await owner.productInventories.remainders({ ids: syrup });

    expect(remainders.data).toEqual([expect.objectContaining({ remainder: 20, expired: 15 })]);
    expect(everywhere.data).toEqual([expect.objectContaining({ remainder: 20, expired: 15 })]);

    // A customer hears only of the 5 that can be sold.
    expect((await owner.productInventories.stock({ ids: syrup })).data).toEqual([
      expect.objectContaining({
        remainder: 5,
        branches: [expect.objectContaining({ remainder: 5 })],
      }),
    ]);

    // An unpaid order reserves the 5 good ones; the till may not sell them again.
    await hr.stockMoves.replace({
      docType: 'order',
      docId: 'syrup-web',
      version: 1,
      requireStock: true,
      lines: [{ productId: syrup, ...place(), soonOut: 5 }],
    });

    await expect(
      hr.stockMoves.replace({
        docType: 'order',
        docId: 'syrup-till',
        version: 1,
        requireStock: true,
        lines: [{ productId: syrup, ...place(), count: -1 }],
      }),
    ).rejects.toMatchObject({ status: 409, code: 'INSUFFICIENT_STOCK', data: { remainder: 0 } });

    // Writing the expired lot off takes it out of on hand and expired alike.
    await hr.stockMoves.replace({
      docType: 'writeOff',
      docId: 'syrup-old',
      version: 1,
      requireStock: true,
      lines: [{ productId: syrup, ...place(), count: -15, lotNumber: 'OLD' }],
    });

    expect((await owner.productInventories.list({ productIds: syrup })).data).toEqual([
      expect.objectContaining({ remainder: 5, soonOut: 5, expired: 0 }),
    ]);
  });

  it("goes by the organisation's day, not UTC's, for when a lot expires", async () => {
    const owner = t.owner();
    const hr = t.hr();

    const milk = (
      await owner.products.create({ kind: 'goods', name: 'Milk', stockTracking: 'lot' })
    ).id;

    await owner.organizations.update({ timezone: 'Asia/Ulaanbaatar' });

    await hr.stockMoves.replace({
      docType: 'receipt',
      docId: 'milk-1',
      version: 1,
      date: '2026-01-09T09:00:00+08:00',
      lines: [{ productId: milk, ...place(), count: 2, lotNumber: 'M1', expiresOn: '2026-01-10' }],
    });

    // 07:00 on the 11th in Ulaanbaatar is still the 10th in UTC; the lot's last day has passed.
    await expect(
      hr.stockMoves.replace({
        docType: 'order',
        docId: 'milk-late',
        version: 1,
        date: '2026-01-11T07:00:00+08:00',
        requireStock: true,
        lines: [{ productId: milk, ...place(), count: -1 }],
      }),
    ).rejects.toMatchObject({ status: 409, code: 'INSUFFICIENT_STOCK' });

    // On its last day, late in the evening, it still sells.
    const sold = await hr.stockMoves.replace({
      docType: 'order',
      docId: 'milk-ok',
      version: 1,
      date: '2026-01-10T23:00:00+08:00',
      requireStock: true,
      lines: [{ productId: milk, ...place(), count: -1 }],
    });

    expect(sold.moves.map((move) => `${move.lotNumber}:${move.count}`)).toEqual(['M1:-1']);
  });
});
