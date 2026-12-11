import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

const mainsOf = (page: { data: { mainProductId: string }[] }) =>
  page.data.map((row) => row.mainProductId);

describe('eBarimt product groups list', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  it('pages the groups in order, and finds them by product, search and state', async () => {
    const goods = (name: string, code: string) =>
      t.owner().products.create({ kind: 'goods', name, code });

    const [cola, juice, beer, bottle, can] = [
      await goods('Cola', 'C1'),
      await goods('Juice', 'J1'),
      await goods('Beer', 'B1'),
      await goods('Bottle deposit', 'D1'),
      await goods('Can deposit', 'D2'),
    ];

    const group = (main: { id: string }, sub: { id: string }, sortOrder: number, isActive = true) =>
      t.owner().ebarimt.createProductGroup({
        mainProductId: main.id,
        subProductId: sub.id,
        sortOrder,
        isActive,
      });

    await group(beer, bottle, 3);
    await group(cola, bottle, 1);
    await group(juice, can, 2, false);

    // In the order they apply, two at a time.
    const first = await t.owner().ebarimt.productGroups({ limit: 2 });

    expect(mainsOf(first)).toEqual([cola.id, juice.id]);
    expect(first.totalCount).toBe(3);
    // Each row brings its products as people know them, so the list asks for no more.
    expect(first.data[0]).toMatchObject({
      main: { code: 'C1', name: 'Cola' },
      sub: { code: 'D1', name: 'Bottle deposit' },
    });

    const next = await t.owner().ebarimt.productGroups({
      limit: 2,
      cursor: first.pageInfo.endCursor ?? undefined,
    });

    expect(mainsOf(next)).toEqual([beer.id]);
    expect(next.pageInfo.hasNextPage).toBe(false);

    expect(mainsOf(await t.owner().ebarimt.productGroups({ subProductId: bottle.id }))).toEqual([
      cola.id,
      beer.id,
    ]);
    expect(mainsOf(await t.owner().ebarimt.productGroups({ mainProductId: juice.id }))).toEqual([
      juice.id,
    ]);
    expect(mainsOf(await t.owner().ebarimt.productGroups({ isActive: false }))).toEqual([juice.id]);
    // By either product's name or code.
    expect(mainsOf(await t.owner().ebarimt.productGroups({ search: 'can dep' }))).toEqual([
      juice.id,
    ]);
    expect(mainsOf(await t.owner().ebarimt.productGroups({ search: 'b1' }))).toEqual([beer.id]);
    expect((await t.other().ebarimt.productGroups({})).data).toEqual([]);
  });

  it('are read by a plugin that sends its own receipts, and by members who manage integrations', async () => {
    const goods = (name: string) => t.owner().products.create({ kind: 'goods', name });
    const [soda, bottle] = [await goods('Soda'), await goods('Bottle')];

    await t.owner().ebarimt.createProductGroup({ mainProductId: soda.id, subProductId: bottle.id });

    // A plugin pairs its own receipts' lines by them: it reads them, never changes them.
    expect(mainsOf(await t.hr().ebarimt.productGroups({ mainProductId: soda.id }))).toEqual([
      soda.id,
    ]);
    await expect(
      t.hr().ebarimt.createProductGroup({ mainProductId: bottle.id, subProductId: soda.id }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(t.member().ebarimt.productGroups({})).rejects.toMatchObject({ status: 403 });
  });
});
