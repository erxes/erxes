// @vitest-environment happy-dom
import type { View } from '@erxes/core-contract';
import { expect, it } from 'vite-plus/test';
import { viewHref } from './viewLinks';

const view: View = {
  id: 'saved',
  name: 'Open',
  recordType: 'customer',
  shared: false,
  editable: true,
  createdBy: 'owner',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  filter: { match: 'all', rules: [{ path: 'subject.name', op: 'eq', value: 'A&B' }] },
  search: 'C++ & tea',
  columns: [],
  sort: null,
};

it('carries the filter and search without leaking unrelated query parameters', () => {
  const original = window.location.href;

  try {
    window.history.replaceState(null, '', '/sales/deals?old=1');
    const url = new URL(viewHref('sales:deal', view), window.location.href);
    expect(url.pathname).toBe('/sales/deals');
    expect(url.searchParams.get('view')).toBe('saved');
    expect(url.searchParams.get('searchValue')).toBe(view.search);
    expect(JSON.parse(url.searchParams.get('advanced') ?? 'null')).toEqual(view.filter);
    expect(url.searchParams.has('old')).toBe(false);
  } finally {
    window.history.replaceState(null, '', original);
  }
});

it('leaves an empty filter and search out of a core link', () => {
  const url = new URL(
    viewHref('customer', { ...view, filter: { match: 'all', rules: [] }, search: '' }),
    window.location.href,
  );

  expect([...url.searchParams]).toEqual([['view', 'saved']]);
});
