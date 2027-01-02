import { expect, it } from 'vite-plus/test';
import { textOf } from './text';

it('keeps zero and false visible but leaves missing fields blank', () => {
  expect([null, undefined, 0, false, '  value  ', 9007199254740993n].map(textOf)).toEqual([
    '',
    '',
    '0',
    'false',
    '  value  ',
    '9007199254740993',
  ]);
});

it('preserves nested nulls and quotes in editable JSON', () => {
  const value = { items: [null, 'a"b', false] };
  expect(JSON.parse(textOf(value))).toEqual(value);
});
