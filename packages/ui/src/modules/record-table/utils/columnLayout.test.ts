import { describe, expect, it } from 'vite-plus/test';
import { fitLayout, mergeColumnOrder, pinColumns, withStructuralFirst } from './columnLayout';

const layout = {
  fittedTo: '',
  columnOrder: ['name', 'email'],
  columnPinning: { start: ['name'], end: [] },
  seen: ['name', 'email'],
  sticky: ['name'],
  pinningTouched: false,
};

describe('mergeColumnOrder', () => {
  it('drops removed columns and puts a new one after the column defined before it', () => {
    expect(mergeColumnOrder(['email', 'name', 'old'], ['name', 'phone', 'email'])).toEqual([
      'email',
      'name',
      'phone',
    ]);
  });

  it('keeps the saved order when the columns are the same', () => {
    const saved = ['b', 'a'];

    expect(mergeColumnOrder(saved, ['a', 'b'])).toBe(saved);
  });
});

describe('pinColumns', () => {
  it('pins a column after the sticky column before it', () => {
    expect(pinColumns(['more', 'name'], ['avatar'], ['more', 'avatar', 'name'])).toEqual([
      'more',
      'avatar',
      'name',
    ]);
  });
});

describe('withStructuralFirst', () => {
  it('puts checkbox and more first only when something is pinned', () => {
    expect(withStructuralFirst(['name'], ['checkbox'])).toEqual(['checkbox', 'name']);
    expect(withStructuralFirst([], ['checkbox'])).toEqual([]);
  });
});

describe('fitLayout', () => {
  it('pins a column that newly became sticky, once', () => {
    const fitted = fitLayout(layout, {
      ids: ['name', 'email'],
      sticky: ['name', 'email'],
      followSticky: false,
    });

    expect(fitted.columnPinning.start).toEqual(['name', 'email']);

    const unpinned = {
      ...fitted,
      columnPinning: { start: ['name'], end: [] },
      pinningTouched: true,
    };

    expect(
      fitLayout(unpinned, {
        ids: ['name', 'email'],
        sticky: ['name', 'email'],
        followSticky: false,
      }).columnPinning.start,
    ).toEqual(['name']);
  });

  it('follows the sticky columns until the member changes the pinning', () => {
    const fitted = fitLayout(layout, { ids: ['name', 'email'], sticky: [], followSticky: true });

    expect(fitted.columnPinning.start).toEqual([]);
  });
});

it('adds leading columns without disturbing a saved reorder', () => {
  const saved = ['email', 'name'];
  expect(mergeColumnOrder(saved, ['id', 'status', 'name', 'email'])).toEqual([
    'id',
    'status',
    'email',
    'name',
  ]);
  expect(saved).toEqual(['email', 'name']);
});

it('drops a stale column even when no replacement was added', () => {
  expect(mergeColumnOrder(['email', 'old', 'name'], ['name', 'email'])).toEqual(['email', 'name']);
});
