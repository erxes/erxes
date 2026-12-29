import { expect, it } from 'vite-plus/test';
import {
  customersCanFill,
  FIELD_TYPES,
  FIELD_TYPE_LIST,
  isFieldType,
  convertTargets,
} from './fieldTypes';

it('distinguishes similar picker labels', () => {
  expect(FIELD_TYPES.email.label).toBe('Email');
  expect(FIELD_TYPES.emails.label).toBe('Emails');
  expect(FIELD_TYPES.text.label).toBe('Text');
  expect(FIELD_TYPES.longText.label).toBe('Long text');
  expect(isFieldType('constructor')).toBe(false);
});

it('excludes computed, linked and internal values from customer forms', () => {
  expect(FIELD_TYPE_LIST.filter((type) => !customersCanFill(type)).toSorted()).toEqual([
    'autoNumber',
    'files',
    'formula',
    'json',
    'member',
    'relation',
    'rollup',
  ]);
});

it('only offers other convertible types', () => {
  expect(convertTargets('number')).toContain('percent');
  expect(convertTargets('number')).not.toContain('number');
  expect(convertTargets('files')).toEqual([]);
});
