import { CORE_EVENT_TYPES, payloadFields } from '@erxes/core-contract';
import { describe, expect, it } from 'vite-plus/test';
import mn from '~/i18n/locales/mn/automations.json';
import { labelKey } from '../useDataLabel';

/** Brand names read the same in every language. */
const BRANDS = new Set(['google', 'apple', 'facebook']);

describe('event value labels', () => {
  it('gives Mongolian every label and fixed value core’s events declare', () => {
    const fields = CORE_EVENT_TYPES.flatMap((event) =>
      'payload' in event ? payloadFields(event.payload) : [],
    ).flatMap((field) => [field, ...(field.items ?? [])]);

    const keys = fields.flatMap(({ label, options }) => [label, ...(options ?? [])]).map(labelKey);

    const missing = keys.filter((key) => !(key in mn['data-label']) && !BRANDS.has(key));

    expect([...new Set(missing)]).toEqual([]);
  });
});
