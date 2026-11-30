// @vitest-environment happy-dom
import type { DataExtensionField } from '@erxes/core-contract';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { i18n, i18nReady } from '~/i18n';
import { DataValueCell } from '../dataColumns';

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

const relationTo = (targetRecordType: string): DataExtensionField => ({
  id: 'f1',
  recordType: 'core.product',
  key: 'supplier',
  label: 'Supplier',
  description: null,
  icon: null,
  type: 'relation',
  options: [],
  relation: {
    kind: 'manyToOne',
    side: 'source',
    targetRecordType,
    inverseFieldId: 'f2',
    onDelete: 'setNull',
  },
  settings: {},
  groupId: null,
  plugin: null,
  position: 0,
  status: 'active',
  createdAt: '2026-11-30T00:00:00.000Z',
  updatedAt: '2026-11-30T00:00:00.000Z',
});

const record = (id: string, label: string) => ({
  id,
  objectKey: 'supplier',
  label,
  values: {},
  position: 0,
  createdBy: null,
  updatedBy: null,
  createdAt: '2026-11-30T00:00:00.000Z',
  updatedAt: '2026-11-30T00:00:00.000Z',
  deletedAt: null,
});

let root: Root | undefined;

const cellText = async (field: DataExtensionField, value: string) => {
  const host = document.createElement('div');

  root = createRoot(host);

  await act(async () =>
    root?.render(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(
          QueryClientProvider,
          { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
          createElement(DataValueCell, { field, value }),
        ),
      ),
    ),
  );
  await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

  return host.textContent;
};

describe("a relation's list cell", () => {
  beforeAll(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    await i18nReady;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);

      if (url.includes('/data-objects/supplier/records')) {
        return json({ data: [record('r1', 'Acme Trading')], nextCursor: null });
      }

      return json({});
    });
  });

  afterEach(() => {
    act(() => root?.unmount());
  });

  it('names the linked record of a custom object', async () => {
    expect(await cellText(relationTo('custom.supplier'), 'r1')).toBe('Acme Trading');
  });

  it("shows the id of a record type it can't look up", async () => {
    expect(await cellText(relationTo('sales.deal'), 'd1')).toBe('d1');
  });
});
