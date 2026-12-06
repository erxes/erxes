// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v7';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({
    user: { fullName: 'Saraa Bold', username: null, email: 'saraa@example.com' },
    organization: { country: 'MN' },
    permissions: [],
  }),
}));

type Entry = {
  id: number;
  conversationId: number;
  kind: string;
  model?: unknown[];
  data?: unknown;
};

const asked = (id: number, text: string): Entry => ({
  id,
  conversationId: 0,
  kind: 'assistant.user',
  data: [{ type: 'text', text }],
});

const noted = (id: number): Entry => ({
  id,
  conversationId: 0,
  kind: 'pi.assistant',
  model: [{ role: 'assistant', content: [{ type: 'text', text: `Note ${id}` }] }],
});

const RUNNING = { 'pi.live': { run: { taskId: 'run-1' } } };

const THREAD = {
  id: 't1',
  title: 'Orders',
  actsAs: null,
  plugin: null,
  agentKey: null,
  instance: null,
  pinned: false,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const ANSWERS: Record<string, () => unknown> = {
  '/core/v1/plugins': () => ({ data: [] }),
  '/core/v1/assistant/providers': () => ({ data: [{ provider: 'openai' }] }),
  '/core/v1/assistant/settings': () => ({
    codeMode: false,
    defaultProvider: null,
    defaultModel: null,
  }),
  '/core/v1/assistant/models': () => ({
    data: [
      {
        provider: 'openai',
        error: null,
        models: [{ id: 'gpt-a', family: 'gpt', name: 'GPT A', recommended: true, thinking: null }],
      },
    ],
  }),
  '/core/v1/assistant/appearance': () => ({ body: 'circle', color: 'ink', expression: 'neutral' }),
  '/core/v1/assistant/threads': () => ({
    data: [THREAD],
    pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
  }),
  '/core/v1/assistant/threads/t1': () => THREAD,
};

const server = {
  history: [] as Entry[],
  window: { entries: [] as Entry[], before: undefined as number | undefined },
  failures: 0,
  pages: [] as URLSearchParams[],
  streams: [] as ReadableStreamDefaultController<Uint8Array>[],
};

const encoder = new TextEncoder();

const sse = (event: unknown) =>
  encoder.encode(`event: message\ndata: ${JSON.stringify(event)}\n\n`);

const watch = () => {
  const { entries, before } = server.window;

  const value = {
    conversation: { id: 0 },
    entries,
    ...(before === undefined ? {} : { before }),
    docs: RUNNING,
  };

  return new Response(
    new ReadableStream<Uint8Array>({
      start: (controller) => {
        server.streams.push(controller);
        controller.enqueue(sse({ value }));
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  );
};

const entriesPage = (query: URLSearchParams) => {
  server.pages.push(query);

  if (server.failures > 0) {
    server.failures -= 1;

    return Response.json({ code: 'INTERNAL_SERVER_ERROR', message: 'Busy' }, { status: 500 });
  }

  const max = Number(query.get('maxEntryId') ?? Infinity);
  const min = Number(query.get('minEntryId') ?? -Infinity);
  const limit = Number(query.get('limit') ?? 100);
  const ascending = query.get('order') === 'ascending';

  const matching = server.history
    .filter((entry) => entry.id >= min && entry.id <= max)
    .toSorted((a, b) => (ascending ? a.id - b.id : b.id - a.id));

  return Response.json({ entries: matching.slice(0, limit), more: matching.length > limit });
};

const answer = async (input: RequestInfo | URL) => {
  const request = input instanceof Request ? input : new Request(String(input));
  const url = new URL(request.url);

  if (url.pathname === '/core/v1/assistant/threads/t1/watch') return watch();

  if (url.pathname === '/core/v1/assistant/threads/t1/entries')
    return entriesPage(url.searchParams);

  const reply = ANSWERS[url.pathname];

  return reply
    ? Response.json(reply())
    : Response.json({ code: 'NOT_FOUND', message: 'Not found' }, { status: 404 });
};

const commit = (ops: unknown[]) => {
  for (const stream of server.streams) stream.enqueue(sse({ ops }));
};

const ROW_PX = 100;

const scrolled = new WeakMap<Element, number>();

const rowsOf = (element: Element) => [...element.querySelectorAll('[data-row]')];

const rowTop = (row: Element) => {
  const list = row.closest('ol');
  const scroller = list?.parentElement;

  return list && scroller ? rowsOf(list).indexOf(row) * ROW_PX - (scrolled.get(scroller) ?? 0) : 0;
};

const layout = () =>
  Object.defineProperties(HTMLElement.prototype, {
    scrollHeight: {
      configurable: true,
      get(this: HTMLElement) {
        return rowsOf(this).length * ROW_PX;
      },
    },
    clientHeight: { configurable: true, get: () => 600 },
    scrollTop: {
      configurable: true,
      get(this: HTMLElement) {
        return scrolled.get(this) ?? 0;
      },
      set(this: HTMLElement, value: number) {
        scrolled.set(this, value);
      },
    },
    getBoundingClientRect: {
      configurable: true,
      value(this: HTMLElement) {
        const top = this.hasAttribute('data-row') ? rowTop(this) : 0;

        return new DOMRect(0, top, 600, this.hasAttribute('data-row') ? ROW_PX : 600);
      },
    },
  });

let root: Root | undefined;

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('fetch', answer);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  layout();
  await Promise.all([import('../AssistantPage'), import('../Conversation'), import('~/i18n')]);
}, 30_000);

beforeEach(() => {
  server.failures = 0;
  server.pages = [];
  server.streams = [];
});

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

const openThread = async (text: string) => {
  const { i18n, i18nReady } = await import('~/i18n');
  const { AssistantPage } = await import('../AssistantPage');

  await i18nReady;
  await i18n.loadNamespaces('assistant');

  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);
  window.history.replaceState(null, '', '/assistant?thread=t1');

  const routes = createElement(
    Routes,
    null,
    createElement(Route, { path: '/assistant', element: createElement(AssistantPage) }),
  );

  await act(async () => {
    root?.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
        createElement(
          I18nextProvider,
          { i18n },
          createElement(BrowserRouter, null, createElement(NuqsAdapter, null, routes)),
        ),
      ),
    );
  });
  await vi.waitFor(() => expect(container.textContent).toContain(text), { timeout: 4000 });

  return container;
};

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => noted(from + index));

const longRun = () => {
  server.history = [asked(1, 'Count every order'), ...range(2, 260)];
  server.window = { entries: server.history.slice(160), before: 160 };
};

const button = (container: HTMLElement, label: string) =>
  [...container.querySelectorAll('button')].find((each) => each.textContent.includes(label));

const scroller = (container: HTMLElement) => {
  const element = container.querySelector('ol')?.parentElement;

  if (!element) throw new Error('no transcript');

  return element;
};

describe('a long conversation’s history', () => {
  it('loads back to the prompt that started a run the watch window no longer holds', async () => {
    longRun();

    const chat = await openThread('Note 260');

    await vi.waitFor(() => expect(chat.textContent).toContain('Count every order'));
    expect(chat.textContent).toContain('Note 100');
    expect(server.pages[0]?.get('maxEntryId')).toBe('160');
  });

  it('keeps what it showed when the live window drops its oldest entries', async () => {
    longRun();

    const chat = await openThread('Note 260');

    await vi.waitFor(() => expect(chat.textContent).toContain('Count every order'));

    server.history.push(...range(261, 361));

    await act(async () =>
      commit([
        ['p', ['entries'], 100, 0, range(261, 361)],
        ['p', ['entries'], 0, 101, []],
        ['s', ['before'], 261],
      ]),
    );

    await vi.waitFor(() => expect(chat.textContent).toContain('Note 361'));
    await vi.waitFor(() => expect(chat.textContent).toContain('Note 261'));
    expect(server.pages.at(-1)?.toString()).toBe(
      'minEntryId=261&maxEntryId=261&order=ascending&limit=100',
    );
    expect(chat.textContent).toContain('Note 161');
    expect(chat.textContent).toContain('Count every order');
  });

  it('loads the page before the window as the reader nears the top, keeping their place', async () => {
    server.history = [
      asked(1, 'First question'),
      ...range(2, 199),
      asked(200, 'Second question'),
      ...range(201, 260),
    ];
    server.window = { entries: server.history.slice(160), before: 160 };

    const chat = await openThread('Second question');
    const element = scroller(chat);

    const read = () =>
      [...chat.querySelectorAll('[data-row]')].find((row) => row.textContent === 'Note 162');

    expect(server.pages).toEqual([]);
    expect(chat.textContent).not.toContain('Note 160');

    await act(async () => element.dispatchEvent(new Event('scroll')));
    await act(async () => {
      element.scrollTop = ROW_PX;
      element.dispatchEvent(new Event('scroll'));
    });

    const before = read()?.getBoundingClientRect().top;

    await vi.waitFor(() => expect(chat.textContent).toContain('Note 61'));

    expect(server.pages.map((page) => page.get('maxEntryId'))).toEqual(['160']);
    expect(read()?.getBoundingClientRect().top).toBe(before);
    expect(chat.textContent).not.toContain('First question');
  });

  it('says when earlier messages fail to load and loads them on Try again', async () => {
    longRun();
    server.failures = 1;

    const chat = await openThread('Note 260');

    await vi.waitFor(() => expect(chat.textContent).toContain('Earlier messages did not load'));
    expect(chat.textContent).not.toContain('Count every order');

    await act(async () => button(chat, 'Try again')?.click());

    await vi.waitFor(() => expect(chat.textContent).toContain('Count every order'));
    expect(chat.textContent).not.toContain('Earlier messages did not load');
  });
});
