import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RecordPage,
  type TRecordDraftProps,
  type TRecordSlotProps,
  type TRelationTabProps,
  useOpenRecord,
  usePanelExpanded,
  useRecordPanel,
} from 'erxes-ui';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v7';
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { vi } from 'vite-plus/test';

// Three plugins (tasks, stark, xy) whose records core's side panel and record pages draw.
// A test file mocks `@module-federation/enhanced/runtime` with `CONFIGS`, calls
// `setUpPlugins` before its tests and `unmount` after each.

const Icon = () => null;

const Name = ({ contentType, contentId }: TRecordSlotProps) =>
  createElement('span', null, `${contentType === 'tasks:task' ? 'Task' : 'Item'} ${contentId}`);

const Detail = ({ contentId }: TRecordSlotProps) =>
  createElement('p', null, `${contentId} ${usePanelExpanded() ? 'on its page' : 'in the panel'}`);

const ItemNew = ({ defaults, onCreated }: TRecordDraftProps) =>
  createElement(
    'button',
    { type: 'button', onClick: () => onCreated('d9') },
    `Save item in ${String(defaults.stageId)}`,
  );

/** The header's actions: deleting takes the record out of where it shows. */
const ItemActions = () => {
  const panel = useRecordPanel();

  return createElement('button', { type: 'button', onClick: () => panel?.dismiss() }, 'Delete');
};

const Terms = ({ contentId }: TRecordSlotProps) =>
  createElement('p', null, `Terms of ${contentId}`);

const termsTab = { value: 'terms', label: 'Terms', icon: Icon, component: Terms };
const notesTab = { value: 'notes', label: 'Notes', icon: Icon, component: () => 'Item notes' };

const Broken = () => {
  throw new Error('item exploded');
};

/** The stark plugin's Items tab: the host's customers' items, each opening in the panel. */
const ItemsTab = ({ customerIds }: TRelationTabProps) => {
  const { open } = useOpenRecord();

  return createElement(
    'button',
    { type: 'button', onClick: () => open({ contentType: 'stark:item', contentId: 'd1' }) },
    `Item d1 of ${customerIds.join()}`,
  );
};

const item = {
  title: 'Item',
  icon: Icon,
  Title: Name,
  Actions: ItemActions,
  Detail,
  New: ItemNew,
  detailPath: (id: string) => `/stark/items/${id}`,
};

/** The `./config` each plugin remote exposes. */
export const CONFIGS: Record<string, unknown> = {
  'tasks_ui/config': {
    name: 'tasks',
    path: 'tasks',
    recordTypes: [
      {
        contentType: 'tasks:task',
        title: 'Task',
        icon: Icon,
        Title: Name,
        Detail,
        detailPath: (id: string) => `/tasks/${id}`,
        // Every task here belongs to customer c1.
        contacts: (id: string) => ({
          queryKey: ['task-contacts', id],
          queryFn: async () => ({ customerIds: ['c1'], companyIds: [] }),
        }),
        // Data Extensions fields core defines, values the plugin keeps.
        dataFields: {
          type: 'tasks.task',
          values: (id: string) => ({
            queryKey: ['task-fields', id],
            queryFn: async () => ({}),
          }),
          save: async () => undefined,
        },
      },
    ],
  },
  'stark_ui/config': {
    name: 'stark',
    path: 'stark',
    recordTypes: [
      { ...item, contentType: 'stark:item', tabs: [{ ...termsTab, expandedOnly: true }, notesTab] },
      { ...item, contentType: 'stark:broken', Detail: Broken },
      {
        ...item,
        contentType: 'stark:contract',
        detailPath: (id: string) => `/stark/contracts/${id}`,
        tabs: [termsTab],
      },
      // Not the plugin's own type, and a page outside the plugin's: both left out.
      { ...item, contentType: 'shop:order' },
      { ...item, contentType: 'stark:quote', detailPath: (id: string) => `/contacts/${id}` },
    ],
    relationTabs: [
      { name: 'items', title: 'Items', icon: Icon, hosts: ['tasks:task'], component: ItemsTab },
      // Names no hosts: customers and companies only.
      { name: 'quotes', title: 'Quotes', icon: Icon, component: ItemsTab },
    ],
  },
  'xy_ui/config': {
    name: 'xy',
    path: 'xy',
    checkAccess: async () => false,
    recordTypes: [{ ...item, contentType: 'xy:employee', detailPath: (id: string) => `/xy/${id}` }],
    relationTabs: [{ name: 'employees', title: 'Employees', icon: Icon, component: ItemsTab }],
  },
};

let root: Root | undefined;

export const setUpPlugins = async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubEnv(
    'PUBLIC_PLUGINS',
    ['tasks_ui', 'stark_ui', 'xy_ui']
      .map((name) => `${name}@http://plugins.test/${name}.js`)
      .join(),
  );
  // No core here: the registry fails and the local plugins still load.
  vi.stubGlobal('fetch', async () => Promise.reject(new Error('offline')));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);

  const { setRecordPage } = await import('erxes-ui');
  const { RecordPageView } = await import('~/modules/side-panel/RecordPage');

  setRecordPage(RecordPageView);
};

export const unmount = () => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
};

/** Where the app is: the page and the side panel's route. */
const Address = () => {
  const { pathname, search } = useLocation();

  return createElement('output', null, `${pathname}${decodeURIComponent(search)}`);
};

/** URL query state through the router, as web's `App` sets it up. */
const QueryState = ({ children }: { children?: ReactNode }) => {
  // The adapter's type takes its children as a prop.
  const props: Parameters<typeof NuqsAdapter>[0] = {
    defaultOptions: { shallow: false, history: 'push' },
    children,
  };

  return createElement(NuqsAdapter, props);
};

/** A plugin's list: it opens a draft item in a stage, a contract on a tab, and saved items. */
const ItemsList = () => {
  const { open, openNew } = useOpenRecord();

  return [
    createElement(
      'button',
      { key: 'new', type: 'button', onClick: () => openNew('stark:item', { stageId: 's1' }) },
      'Add item',
    ),
    ...['terms', 'notes'].map((tab) =>
      createElement(
        'button',
        {
          key: tab,
          type: 'button',
          onClick: () => open({ contentType: 'stark:contract', contentId: 'k1', tab }),
        },
        `Contract on ${tab}`,
      ),
    ),
    ...['d1', 'd2'].map((id) =>
      createElement(
        'button',
        {
          key: id,
          type: 'button',
          onClick: () => open({ contentType: 'stark:item', contentId: id }),
        },
        `Open ${id}`,
      ),
    ),
  ];
};

/** The plugin's route for a item's own page. */
const ItemPage = () =>
  createElement(RecordPage, { contentType: 'stark:item', contentId: useParams().id ?? '' });

/** An item's page in its list: closing it goes back to that list's items. */
const PipelineItemPage = () => {
  const { listId = '', id = '' } = useParams();

  return createElement(RecordPage, {
    contentType: 'stark:item',
    contentId: id,
    listPath: `/stark/lists/${listId}`,
  });
};

/** The app at `url`: the plugin's pages, with core's side panel beside them. */
export const render = async (url: string) => {
  const { SidePanelLayout } = await import('~/modules/side-panel/SidePanelLayout');
  const { PanelRecordOpener } = await import('~/modules/side-panel/PanelRecordOpener');
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);

  // nuqs reads the browser's address, as web runs it.
  window.history.replaceState(null, '', url);

  const app = createElement(
    BrowserRouter,
    null,
    createElement(
      QueryState,
      null,
      createElement(Address),
      createElement(
        PanelRecordOpener,
        null,
        createElement(
          Routes,
          null,
          createElement(Route, { path: '/stark/items/:id', element: createElement(ItemPage) }),
          createElement(Route, {
            path: '/stark/lists/:listId/items/:id',
            element: createElement(PipelineItemPage),
          }),
          createElement(Route, { path: '*', element: createElement(ItemsList) }),
        ),
      ),
      createElement(SidePanelLayout),
    ),
  );

  await act(async () => {
    root?.render(createElement(QueryClientProvider, { client: new QueryClient() }, app));
  });

  return container;
};

export const click = (element: Element | null | undefined) =>
  act(async () => {
    if (element instanceof HTMLElement) element.click();
  });

export const button = (container: HTMLElement, text: string) =>
  [...container.querySelectorAll('button')].find((candidate) => candidate.textContent === text);

export const address = (container: HTMLElement) => container.querySelector('output')?.textContent;

export const panel = (container: HTMLElement) =>
  container.querySelector('[data-record-side-panel]')?.textContent ?? '';

export const tabNames = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-panel-tab]')].map((tab) => tab.textContent);

export const selectedTab = (container: HTMLElement) =>
  container.querySelector('[data-panel-tab][aria-selected="true"]')?.textContent;
