import { expect, it } from 'vite-plus/test';
import { treeRows } from './treeRows';

it('sorts siblings locally and keeps a missing parent from hiding a subtree', () => {
  const items = [
    { id: 'leaf', parentId: 'child', name: 'Zulu' },
    { id: 'last', parentId: 'root', name: 'Delta' },
    { id: 'root', parentId: 'missing', name: 'Gamma' },
    { id: 'other', parentId: null, name: 'Beta' },
    { id: 'child', parentId: 'root', name: 'Alpha' },
  ];

  const rows = treeRows(items, (item) => item.name);

  expect(rows.map(({ order, hasChildren }) => [order, hasChildren])).toEqual([
    ['other/', false],
    ['root/', true],
    ['root/child/', true],
    ['root/child/leaf/', false],
    ['root/last/', false],
  ]);
});
