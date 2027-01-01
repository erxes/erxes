// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vite-plus/test';

vi.mock('~/modules/auth/session', () => ({ useCan: () => () => true }));

interface Fact {
  id: string;
  key: string;
  content: string;
}

/** What the assistant remembers on the server. */
let facts: Fact[] = [];

const row = (fact: Fact) => ({
  ...fact,
  customerId: null,
  customerName: null,
  source: 'agent',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
});

const Saved = { parse: (body: unknown) => Object.assign({ key: '', content: '' }, body) };

const answer = async (input: RequestInfo | URL) => {
  const request = input instanceof Request ? input : new Request(input);

  if (request.method === 'DELETE') {
    facts = facts.filter(({ id }) => !request.url.endsWith(id));

    return Response.json({ ok: true });
  }

  if (request.method === 'PUT') {
    const { key, content } = Saved.parse(await request.json());

    facts = [{ id: 'memory-1', key, content }];

    return Response.json(row({ id: 'memory-1', key, content }));
  }

  return Response.json({ enabled: true, data: facts.map(row) });
};

let root: Root | undefined;

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('fetch', answer);
  await Promise.all([import('../MemoryRow'), import('~/i18n')]);
}, 30_000);

beforeEach(() => {
  facts = [{ id: 'memory-1', key: 'currency', content: 'Prices in MNT' }];
});

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

const show = async (before: string | null, settled = true) => {
  const { i18n, i18nReady } = await import('~/i18n');
  const { MemoryRow } = await import('../MemoryRow');

  await i18nReady;
  await i18n.loadNamespaces(['assistant', 'settings']);

  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);

  const note = {
    ok: true as const,
    id: 'memory-1',
    key: 'currency',
    content: 'Prices in MNT',
    before,
  };

  await act(async () =>
    root?.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
        createElement(I18nextProvider, { i18n }, createElement(MemoryRow, { note, settled })),
      ),
    ),
  );

  return container;
};

const undo = async (container: HTMLElement) => {
  const button = () =>
    [...container.querySelectorAll('button')].find((each) => each.textContent === 'Undo');

  await vi.waitFor(() => expect(button()?.disabled).toBe(false));
  await act(async () => button()?.click());
  await vi.waitFor(() => expect(container.textContent).toContain('Undone'));
};

it('forgets a fact it just learned on Undo', async () => {
  const container = await show(null);

  expect(container.textContent).toContain('Learned: Prices in MNT');
  await undo(container);
  expect(facts).toEqual([]);
  expect(container.textContent).not.toContain('Edit');
});

it('goes back to what the fact replaced on Undo', async () => {
  await undo(await show('Prices in USD'));
  expect(facts).toMatchObject([{ key: 'currency', content: 'Prices in USD' }]);
});

it('goes on from a fact that was forgotten and brought back under another id', async () => {
  facts = [{ id: 'memory-2', key: 'currency', content: 'Prices in MNT' }];
  await undo(await show('Prices in USD'));
  expect(facts).toMatchObject([{ key: 'currency', content: 'Prices in USD' }]);
});

it('offers no Undo for a fact renamed since, which would leave both', async () => {
  facts = [{ id: 'memory-1', key: 'price-currency', content: 'Prices in MNT' }];

  const container = await show('Prices in USD');

  await vi.waitFor(() => expect(container.textContent).toContain('Edit'));
  expect(container.textContent).not.toContain('Undo');
});

it('offers nothing to change while the reply is still being written', async () => {
  const container = await show(null, false);

  expect(container.textContent).toContain('Learned: Prices in MNT');
  expect(container.querySelector('button')).toBeNull();
});
