import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

// The products list's own order: by code in code point order, those without a code last.

const codes = (page: { data: { code: string | null }[] }) => page.data.map((p) => p.code);

describe('the products list order', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  /** The ids met paging one product at a time from `cursor`, to the end of the list that way. */
  const walk = async (
    direction: 'forward' | 'backward',
    cursor?: string,
    seen: string[] = [],
  ): Promise<string[]> => {
    const page = await t.owner().products.list({ limit: 1, cursor, direction });
    const ids = [...seen, ...page.data.map((p) => p.id)];

    const more =
      direction === 'forward' ? page.pageInfo.hasNextPage : page.pageInfo.hasPreviousPage;

    return more ? walk(direction, page.pageInfo.endCursor ?? undefined, ids) : ids;
  };

  it('lists products by code in code point order, those without a code last, page by page', async () => {
    await Promise.all(
      ['B-2', null, 'A-10', 'a-1', 'A-9', null].map((code) =>
        t.owner().products.create({ kind: 'goods', name: `Item ${code}`, code }),
      ),
    );

    const first = await t.owner().products.list({ limit: 2 });

    const second = await t
      .owner()
      .products.list({ limit: 2, cursor: first.pageInfo.endCursor ?? undefined });

    const third = await t
      .owner()
      .products.list({ limit: 2, cursor: second.pageInfo.endCursor ?? undefined });

    expect([codes(first), codes(second), codes(third)]).toEqual([
      ['A-10', 'A-9'],
      ['B-2', 'a-1'],
      [null, null],
    ]);

    const back = await t.owner().products.list({
      limit: 2,
      cursor: third.pageInfo.startCursor ?? undefined,
      direction: 'backward',
    });

    expect(codes(back)).toEqual(['B-2', 'a-1']);
    expect(back.pageInfo).toMatchObject({ hasPreviousPage: true, hasNextPage: true });

    // One at a time each way, across the products without a code, meets each once in order.
    const ids = [first, second, third].flatMap((page) => page.data.map((p) => p.id));
    const last = ids.at(-1);

    expect(await walk('forward')).toEqual(ids);
    expect(await walk('backward', last)).toEqual(ids.slice(0, -1).toReversed());

    // Reopening at a product without a code keeps it on the page.
    const reopened = await t
      .owner()
      .products.list({ limit: 2, cursor: last, cursorMode: 'inclusive', direction: 'backward' });

    expect(reopened.data.map((p) => p.id)).toEqual(ids.slice(-2));
    expect(reopened.pageInfo).toMatchObject({ hasPreviousPage: true, hasNextPage: false });
  });
});
