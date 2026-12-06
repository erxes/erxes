// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeAll, describe, expect, it } from 'vite-plus/test';
import { i18n, i18nReady } from '~/i18n';
import { RunTrace } from '../RunTrace';
import { transcriptOf } from '../transcriptRows';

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
});

interface Call {
  id: string;
  name: string;
  args: Record<string, unknown>;
  output: Record<string, unknown>;
}

const search = (id: string, query: string): Call => ({
  id,
  name: 'searchApi',
  args: { query },
  output: { procedures: [] },
});

const call = (id: string, title: string): Call => ({
  id,
  name: 'callApi',
  args: { procedure: 'customers.update', input: { id: 'c1' }, title },
  output: { ok: true, result: {} },
});

const ASKED_AT = 1_795_554_000_000;

const answeredAt = (index: number, count: number) =>
  ASKED_AT + (index === count - 1 ? 201_000 : 2_000 * (index + 1));

const entriesOf = (calls: Call[]) => [
  {
    id: 1,
    kind: 'assistant.user',
    data: [{ type: 'text', text: 'Tag Anna VIP' }],
    model: [{ role: 'user', content: 'Tag Anna VIP', timestamp: ASKED_AT }],
  },
  {
    id: 2,
    kind: 'pi.assistant',
    model: [
      {
        role: 'assistant',
        content: calls.map(({ id, name, args }) => ({
          type: 'toolCall',
          id,
          name,
          arguments: args,
        })),
        stopReason: 'toolUse',
        timestamp: ASKED_AT + 500,
      },
    ],
  },
  ...calls.map(({ id, name, output }, index) => ({
    id: 100,
    kind: 'pi.toolResult',
    model: [
      {
        role: 'toolResult',
        toolCallId: id,
        toolName: name,
        content: [{ type: 'text', text: JSON.stringify(output) }],
        isError: false,
        timestamp: answeredAt(index, calls.length),
      },
    ],
  })),
];

const render = (calls: Call[], live = false) => {
  const reply = transcriptOf({ entries: entriesOf(calls), docs: {} }).messages.at(-1);

  if (reply?.role !== 'assistant') throw new Error('no reply');

  const row = reply.rows.find((item) => item.kind === 'steps');

  if (row?.kind !== 'steps') throw new Error('no steps row');

  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);
  const { startedAt, endedAt } = reply;
  const steps = createElement(RunTrace, { rows: [row], live, startedAt, endedAt });

  const translated = createElement(I18nextProvider, { i18n }, steps);

  act(() =>
    root?.render(createElement(QueryClientProvider, { client: new QueryClient() }, translated)),
  );

  const button = (name: string) => {
    const found = [...container.querySelectorAll('button')].find((item) =>
      item.textContent?.includes(name),
    );

    if (!found) throw new Error(`no button ${name}`);

    return found;
  };

  return { container, open: (name: string) => act(() => button(name).click()) };
};

describe('the steps a reply took', () => {
  it('reads as plain actions: lookups folded into one row, changes by what they did', () => {
    const view = render([
      search('s1', 'customers.update tags.list'),
      search('s2', '+customers.update'),
      search('s3', 'tags list search'),
      call('c1', 'Find the VIP tag'),
      call('c2', 'Tag Anna Keller VIP'),
    ]);

    view.open('Worked for 3m 21s');

    const text = view.container.textContent;

    expect(text).toContain('Looked up how to do it');
    expect(text).toContain('×3');
    expect(text).toContain('0:08');
    expect(text).toContain('3:21');
    expect(text).toContain('Find the VIP tag');
    expect(text).toContain('Tag Anna Keller VIP');
    expect(text).not.toContain('+customers.update');

    view.open('Looked up how to do it');

    expect(view.container.textContent).toContain('+customers.update');
  });

  it('keeps showing the last step between steps instead of counting them', () => {
    const view = render([search('s1', 'deals'), call('c1', 'List open deals')], true);

    expect(view.container.textContent).toContain('List open deals');
    expect(view.container.textContent).not.toContain('Working on it…');
    expect(view.container.textContent).not.toContain('2 steps');
  });
});

const RESULTS = [
  'visit.mn/naadam',
  'wiki.example/Naadam',
  'news.mn/a',
  'tour.mn/b',
  'blog.mn/c',
].map((path, index) => ({
  title: `Naadam ${index + 1}`,
  url: `https://${path}`,
  snippet: `About Naadam ${index + 1}`,
}));

const webSearch: Call = {
  id: 'w1',
  name: 'webSearch',
  args: { query: 'naadam 2026' },
  output: { ok: true, results: RESULTS },
};

const readPage: Call = {
  id: 'r1',
  name: 'readWebPage',
  args: { url: 'https://visit.mn/naadam' },
  output: {
    ok: true,
    url: 'https://visit.mn/naadam',
    title: 'Naadam 2026',
    description: 'Dates, tickets and events.',
    siteName: 'Visit Mongolia',
    image: 'https://visit.mn/naadam.jpg',
    favicon: 'https://visit.mn/favicon.png',
    published: null,
    ttr: 240,
    truncated: false,
    content: 'The festival runs 11 to 13 July.',
  },
};

describe('web steps', () => {
  it('shows search results as link cards and a read page as a preview card', () => {
    const view = render([webSearch, readPage]);

    view.open('Worked for');

    const text = view.container.textContent;
    const links = () => [...view.container.querySelectorAll<HTMLAnchorElement>('a[href]')];

    expect(text).toContain('Searched “naadam 2026”');
    expect(text).toContain('5 results');
    expect(text).toContain('Read visit.mn');
    expect(text).toContain('Visit Mongolia');
    expect(text).toContain('Dates, tickets and events.');
    expect(text).toContain('4 min read');
    expect(links().map((link) => link.href)).toEqual([
      'https://visit.mn/naadam',
      'https://wiki.example/Naadam',
      'https://news.mn/a',
      'https://tour.mn/b',
      'https://visit.mn/naadam',
    ]);
    expect(links().every((link) => link.target === '_blank' && link.rel.includes('noopener'))).toBe(
      true,
    );
    expect(view.container.querySelector('img[src="https://visit.mn/naadam.jpg"]')).not.toBeNull();

    view.open('Show all 5');

    expect(links()).toHaveLength(6);
  });

  it('marks each kind of step with its own icon in the summary', () => {
    const view = render([webSearch, readPage, call('c1', 'Tag Anna VIP')]);

    const icons = [...view.container.querySelectorAll('svg.tabler-icon')].map((icon) =>
      [...icon.classList].find((name) => name !== 'tabler-icon' && name.startsWith('tabler-icon-')),
    );

    expect(icons).toEqual(
      expect.arrayContaining(['tabler-icon-search', 'tabler-icon-world', 'tabler-icon-bolt']),
    );
  });

  it('says when a web search failed and why', () => {
    const view = render([
      {
        ...webSearch,
        output: { ok: false, code: 'SEARCH_FAILED', message: 'The search engine is busy' },
      },
    ]);

    view.open('Worked for');
    view.open('Web search failed');

    expect(view.container.textContent).toContain('The search engine is busy');
    expect(view.container.querySelectorAll('a[href]')).toHaveLength(0);
  });
});
