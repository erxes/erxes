// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { useDataValuesTab } from '../useDataValuesTab';

const asked: string[] = [];

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

const field = {
  id: 'f1',
  recordType: 'hr.employee',
  key: 'shirt',
  label: 'Shirt size',
  type: 'text',
};

let root: Root | undefined;

const tabsOf = async (contentType: string) => {
  const seen: { labels: string[] } = { labels: [] };

  const Probe = () => {
    seen.labels = useDataValuesTab(contentType, 'r1').map((tab) => tab.label);

    return null;
  };

  root = createRoot(document.createElement('div'));

  await act(async () =>
    root?.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
        createElement(Probe),
      ),
    ),
  );
  await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

  return seen.labels;
};

describe('the Fields tab of a plugin record', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);

      asked.push(url);

      if (url.includes('/record-types')) return json({ data: [{ type: 'hr.employee' }] });

      if (url.includes('/data-fields')) return json({ data: [field] });

      return json({});
    });
  });

  afterEach(() => {
    act(() => root?.unmount());
    asked.length = 0;
  });

  it('never asks for the fields of a record type that cannot carry them', async () => {
    expect(await tabsOf('operation:task')).toEqual([]);
    expect(asked.filter((url) => url.includes('/data-fields'))).toEqual([]);
  });

  it('shows the tab for a record type with fields', async () => {
    expect(await tabsOf('hr:employee')).toEqual(['Fields']);
    expect(asked.some((url) => url.includes('/data-fields') && url.includes('hr.employee'))).toBe(
      true,
    );
  });
});
