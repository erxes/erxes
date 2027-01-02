import { expect, it } from 'vite-plus/test';
import { createSelection } from './selection';

it('extends backwards in visible order and forgets the anchor on clear', () => {
  const selection = createSelection();
  const order = ['a', 'b', 'c', 'd'];
  selection.toggle('d');
  selection.toggle('b', order);
  expect(selection.picked()).toEqual(new Set(['b', 'c', 'd']));
  selection.clear();
  selection.toggle('d', order);
  expect(selection.picked()).toEqual(new Set(['d']));
});

it('does not extend from a row that disappeared after filtering', () => {
  const selection = createSelection();
  selection.toggle('hidden');
  selection.toggle('b', ['a', 'b', 'c']);
  expect(selection.picked()).toEqual(new Set(['hidden', 'b']));
});
