import { pluginInstallations } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { rotatePluginSecret } from '~/modules/plugins/plugins.service';
import { adminDb, useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('stock places', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const ids = { tea: '', ub: '', sales: '', store: '', shelf: '' };

  /** Tea's stock rows as `place: remainder`, sorted. */
  const tea = async () =>
    (await t.owner().productInventories.list({ productIds: ids.tea })).data
      .map((row) => `${row.branchId ?? '_'}.${row.departmentId ?? '_'}: ${row.remainder}`)
      .toSorted();

  const receipt = (docId: string, lines: Record<string, unknown>[], version = 1) =>
    t.hr().stockMoves.replace({
      docType: 'receipt',
      docId,
      version,
      lines: lines.map((line) => ({ productId: ids.tea, ...line })),
    });

  it('refuses a place that is not a branch or department of the organisation', async () => {
    const owner = t.owner();

    ids.tea = (await owner.products.create({ kind: 'goods', name: 'Tea' })).id;
    ids.ub = (await owner.units.create({ kind: 'branch', name: 'Ulaanbaatar' })).id;
    ids.sales = (await owner.units.create({ kind: 'department', name: 'Sales' })).id;

    const elsewhere = (await t.other().units.create({ kind: 'branch', name: 'Globex' })).id;

    await expect(receipt('bad-1', [{ branchId: 'missing', count: 1 }])).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_STOCK_PLACE',
      data: { field: 'branchId', id: 'missing' },
    });
    // A department named as the branch, a branch as the department.
    await expect(receipt('bad-2', [{ branchId: ids.sales, count: 1 }])).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_STOCK_PLACE',
      data: { field: 'branchId', id: ids.sales },
    });
    await expect(receipt('bad-3', [{ departmentId: ids.ub, count: 1 }])).rejects.toMatchObject({
      code: 'INVALID_STOCK_PLACE',
      data: { field: 'departmentId', id: ids.ub },
    });
    // Another organisation's branch is none of this one's.
    await expect(receipt('bad-4', [{ branchId: elsewhere, count: 1 }])).rejects.toMatchObject({
      code: 'INVALID_STOCK_PLACE',
      data: { field: 'branchId', id: elsewhere },
    });
    await expect(
      t.hr().productInventories.increase({
        branchId: ids.sales,
        items: [{ productId: ids.tea, diffCount: 1 }],
      }),
    ).rejects.toMatchObject({ code: 'INVALID_STOCK_PLACE' });
    await expect(
      owner.stockLocations.create({ branchId: ids.sales, name: 'A1' }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_STOCK_PLACE',
      data: { field: 'branchId', id: ids.sales },
    });

    expect(await tea()).toEqual([]);
  });

  it('takes goods at the empty place until a branch or department holds stock', async () => {
    // A small shop: one warehouse, no branches named.
    expect((await receipt('opening', [{ count: 10 }])).result).toBe('applied');

    // Half of it moves to a branch: taking out of the empty place stays open.
    await receipt('move-1', [
      { count: -4 },
      { branchId: ids.ub, departmentId: ids.sales, count: 4 },
    ]);

    expect(await tea()).toEqual(['_._: 6', `${ids.ub}.${ids.sales}: 4`].toSorted());

    // New goods must name a place now, as stock, as goods on the way, or as a direct write.
    await expect(receipt('r-1', [{ count: 1 }])).rejects.toMatchObject({
      status: 409,
      code: 'EMPTY_STOCK_PLACE',
    });
    await expect(receipt('r-2', [{ soonIn: 1 }])).rejects.toMatchObject({
      code: 'EMPTY_STOCK_PLACE',
    });
    await expect(
      t.hr().productInventories.increase({ items: [{ productId: ids.tea, diffCount: 1 }] }),
    ).rejects.toMatchObject({ status: 409, code: 'EMPTY_STOCK_PLACE' });

    // The documents it already took still pass: the same version, or a new one with the same lines.
    expect((await receipt('opening', [{ count: 10 }])).result).toBe('unchanged');
    expect((await receipt('opening', [{ count: 10 }], 2)).result).toBe('applied');
    // Lowered, it gives goods back.
    expect((await receipt('opening', [{ count: 9 }], 3)).result).toBe('applied');

    // A sale from the empty place goes through.
    await t.hr().stockMoves.replace({
      docType: 'order',
      docId: 'o-1',
      version: 1,
      lines: [{ productId: ids.tea, count: -2 }],
    });

    expect(await tea()).toEqual(['_._: 3', `${ids.ub}.${ids.sales}: 4`].toSorted());

    // `_` names no branch and no department: the empty place alone.
    const emptyPlace = await t.owner().productInventories.list({
      productIds: ids.tea,
      branchId: '_',
      departmentId: '_',
    });

    expect(emptyPlace.data.map((row) => [row.branchId, row.departmentId, row.remainder])).toEqual([
      [null, null, 3],
    ]);
  });

  it('keeps a branch or department that holds stock or shelves', async () => {
    const owner = t.owner();

    await expect(owner.units.remove({ id: ids.ub })).rejects.toMatchObject({
      status: 409,
      code: 'UNIT_HOLDS_STOCK',
    });
    await expect(owner.units.remove({ id: ids.sales })).rejects.toMatchObject({
      code: 'UNIT_HOLDS_STOCK',
    });

    // A department with a shelf and no stock.
    ids.store = (await owner.units.create({ kind: 'department', name: 'Store' })).id;
    ids.shelf = (await owner.stockLocations.create({ departmentId: ids.store, name: 'A1' })).id;

    await expect(owner.units.remove({ id: ids.store })).rejects.toMatchObject({
      code: 'UNIT_HOLDS_STOCK',
    });
    await owner.stockLocations.archive({ id: ids.shelf });
    await owner.units.remove({ id: ids.store });

    // All of the branch's stock back to the warehouse: no named place holds any, so it may.
    await receipt('move-2', [
      { branchId: ids.ub, departmentId: ids.sales, count: -4 },
      { count: 4 },
    ]);

    expect(await tea()).toEqual(['_._: 7', `${ids.ub}.${ids.sales}: 0`].toSorted());

    await owner.units.remove({ id: ids.ub });
    await owner.units.remove({ id: ids.sales });
  });

  it('leaves adjustments by hand to accounting while it is installed', async () => {
    // Allowed before accounting is installed (a new plugin installs everywhere in development).
    await t.hr().productInventories.increase({ items: [{ productId: ids.tea, diffCount: 1 }] });

    const secret = await rotatePluginSecret('accounting');

    const token = async (org?: string) =>
      (
        await t.client().plugins.token({
          grant_type: 'client_credentials',
          client_id: 'accounting',
          client_secret: secret,
          org,
        })
      ).access_token;

    await t.client(await token()).plugins.registerManifest({
      title: 'Accounting',
      version: '1',
      scopes: ['inventories:write'],
    });

    const accounting = t.client(await token(t.ids.org));

    await adminDb()
      .update(pluginInstallations)
      .set({ grantedScopes: ['inventories:write'] })
      .where(
        and(eq(pluginInstallations.plugin, 'accounting'), eq(pluginInstallations.orgId, t.ids.org)),
      );

    await expect(
      t.hr().productInventories.increase({ items: [{ productId: ids.tea, diffCount: 1 }] }),
    ).rejects.toMatchObject({ status: 403, code: 'STOCK_KEPT_BY_ACCOUNTING' });
    await expect(
      t.hr().productInventories.set({ items: [{ productId: ids.tea, remainder: 1 }] }),
    ).rejects.toMatchObject({ status: 403, code: 'STOCK_KEPT_BY_ACCOUNTING' });

    // Documents still move stock, and accounting adjusts it.
    expect((await receipt('r-3', [{ count: 1 }])).result).toBe('applied');
    await accounting.productInventories.increase({ items: [{ productId: ids.tea, diffCount: 2 }] });

    expect(await tea()).toContain('_._: 11');

    // Once a branch holds stock, only accounting's vouchers still reach the empty place: core
    // follows its ledger, whose older vouchers may name no place beside ones that do.
    const shop = (await t.owner().units.create({ kind: 'branch', name: 'Shop' })).id;

    await receipt('r-4', [{ branchId: shop, count: 1 }]);
    await expect(receipt('r-5', [{ count: 1 }])).rejects.toMatchObject({
      code: 'EMPTY_STOCK_PLACE',
    });
    expect(
      (
        await accounting.stockMoves.replace({
          docType: 'voucher',
          docId: 'v-1',
          version: 1,
          lines: [{ productId: ids.tea, count: 1 }],
        })
      ).result,
    ).toBe('applied');
    expect(await tea()).toContain('_._: 12');

    // Turned off, it no longer keeps the stock.
    await adminDb()
      .update(pluginInstallations)
      .set({ status: 'disabled' })
      .where(
        and(eq(pluginInstallations.plugin, 'accounting'), eq(pluginInstallations.orgId, t.ids.org)),
      );

    await t.hr().productInventories.set({ items: [{ productId: ids.tea, remainder: 5 }] });

    expect(await tea()).toContain('_._: 5');
  });
});
