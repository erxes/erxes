// @vitest-environment happy-dom
import { orpc } from '@erxes/core-contract/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { i18n, i18nReady } from '~/i18n';
import { RunTrace } from '../RunTrace';
import { TraceList } from '../Steps';
import type { ActivityRow } from '../stepLabels';
import type { Step } from '../transcriptRows';

let root: Root | null = null;

beforeAll(async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  await i18nReady;
  await i18n.loadNamespaces('assistant');
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const step = (fields: Partial<Step>): Step => ({
  key: 's1',
  tool: 'webSearch',
  name: 'webSearch',
  title: null,
  query: 'naadam',
  url: null,
  mcp: null,
  conversationId: null,
  status: 'running',
  input: {},
  output: null,
  error: null,
  at: null,
  ...fields,
});

const RESULTS = { ok: true, results: [{ title: 'Naadam', url: 'https://visit.mn', snippet: 'x' }] };

const mount = (client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) => {
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);

  const show = (element: ReactElement) =>
    act(() =>
      root?.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(I18nextProvider, { i18n }, element),
        ),
      ),
    );

  return { container, show };
};

const trace = (steps: Step[]) =>
  createElement(TraceList, {
    rows: [{ kind: 'steps', key: 'r1', steps } satisfies ActivityRow],
    startedAt: null,
  });

const iconsOf = (container: HTMLElement) =>
  [...container.querySelectorAll('svg.tabler-icon')].map((icon) =>
    [...icon.classList].find((name) => name !== 'tabler-icon' && name.startsWith('tabler-icon-')),
  );

describe('steps while they run', () => {
  it('opens a web step when it finishes, and lets it be closed after', () => {
    const { container, show } = mount();

    show(trace([step({})]));

    expect(container.textContent).not.toContain('visit.mn');

    show(trace([step({ status: 'done', output: RESULTS })]));

    expect(container.textContent).toContain('visit.mn');

    const trigger = [...container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Searched'),
    );

    act(() => trigger?.click());

    expect(container.textContent).not.toContain('visit.mn');
  });

  it('marks a group of API look-ups failed when one failed', () => {
    const { container, show } = mount();

    const searches = [
      step({ key: 'a', tool: 'searchApi', name: 'searchApi', status: 'done' }),
      step({ key: 'b', tool: 'searchApi', name: 'searchApi', status: 'failed' }),
    ];

    show(trace(searches));

    const label = [...container.querySelectorAll('span')].find(
      (span) => span.textContent === 'Looked up how to do it',
    );

    expect(label?.className).toContain('text-destructive-text');
  });

  it('says the connectors could not load instead of showing a plain plug', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));

    const { container, show } = mount();
    const mcp = { slug: 'zernio', tool: 'list_posts' };

    show(trace([step({ key: 'm1', tool: 'callApi', name: 'zernio.list_posts', mcp })]));

    await vi.waitFor(() => expect(container.textContent).toContain('Could not load connectors'));
    expect(iconsOf(container)).toContain('tabler-icon-plug-connected-x');
  });

  it('keeps the plug when connectors load and this one has no logo', () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });

    client.setQueryData(orpc.assistant.mcpServers.queryKey({ input: {} }), {
      data: [],
      appsUrl: 'https://apps.example.com/mcp',
      popularApps: [],
    });

    const { container, show } = mount(client);
    const mcp = { slug: 'zernio', tool: 'list_posts' };

    show(trace([step({ key: 'm1', tool: 'callApi', name: 'zernio.list_posts', mcp })]));

    expect(container.textContent).not.toContain('Could not load connectors');
    expect(iconsOf(container)).toContain('tabler-icon-plug-connected');
  });
});

const live = (steps: Step[]) =>
  createElement(RunTrace, {
    rows: [{ kind: 'steps', key: 'r1', steps } satisfies ActivityRow],
    live: true,
    startedAt: Date.now() - 4000,
    endedAt: null,
  });

describe('the live line', () => {
  const running = [
    step({
      key: 'a',
      tool: 'callApi',
      name: 'tags.list',
      title: 'Find the VIP tag',
      status: 'done',
    }),
    step({ key: 'b', tool: 'searchApi', name: 'searchApi', query: 'customers.update' }),
  ];

  it('shows only what it is doing now, with no tool icon or timer', () => {
    const { container, show } = mount();

    show(live(running));

    expect(container.textContent).toBe('Looking up how to do it');
    expect(iconsOf(container)).toEqual(['tabler-icon-caret-down-filled']);
  });

  it('opens the steps taken so far when clicked', () => {
    const { container, show } = mount();

    show(live(running));

    act(() => container.querySelector('button')?.click());

    expect(container.textContent).toContain('Find the VIP tag');
  });
});
