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

// Three plugins (tasks, sales, hr) whose records core's side panel and record pages draw.
// A test file mocks `@module-federation/enhanced/runtime` with `CONFIGS`, calls
// `setUpPlugins` before its tests and `unmount` after each.

const Icon = () => null;

const Name = ({ contentType, contentId }: TRecordSlotProps) =>
  createElement('span', null, `${contentType === 'tasks:task' ? 'Task' : 'Deal'} ${contentId}`);

const Detail = ({ contentId }: TRecordSlotProps) =>
  createElement('p', null, `${contentId} ${usePanelExpanded() ? 'on its page' : 'in the panel'}`);

const DealNew = ({ defaults, onCreated }: TRecordDraftProps) =>
  createElement(
    'button',
    { type: 'button', onClick: () => onCreated('d9') },
    `Save deal in ${String(defaults.stageId)}`,
  );

/** The header's actions: deleting takes the record out of where it shows. */
const DealActions = () => {
  const panel = useRecordPanel();

  return createElement('button', { type: 'button', onClick: () => panel?.dismiss() }, 'Delete');
};

const Terms = ({ contentId }: TRecordSlotProps) =>
  createElement('p', null, `Terms of ${contentId}`);

const termsTab = { value: 'terms', label: 'Terms', icon: Icon, component: Terms };
const notesTab = { value: 'notes', label: 'Notes', icon: Icon, component: () => 'Deal notes' };
const summaryTab = { value: 'summary', label: 'Summary', icon: Icon, component: () => 'Summary' };

const Broken = () => {
  throw new Error('deal exploded');
};

/** The sales plugin's Deals tab: the host's customers' deals, each opening in the panel. */
const DealsTab = ({ customerIds }: TRelationTabProps) => {
  const { open } = useOpenRecord();

  return createElement(
    'button',
    { type: 'button', onClick: () => open({ contentType: 'sales:deal', contentId: 'd1' }) },
    `Deal d1 of ${customerIds.join()}`,
  );
};

const deal = {
  title: 'Deal',
  icon: Icon,
  Title: Name,
  Actions: DealActions,
  Detail,
  New: DealNew,
  detailPath: (id: string) => `/sales/deals/${id}`,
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
  'sales_ui/config': {
    name: 'sales',
    path: 'sales',
    recordTypes: [
      { ...deal, contentType: 'sales:deal', tabs: [{ ...termsTab, expandedOnly: true }, notesTab] },
      { ...deal, contentType: 'sales:broken', Detail: Broken },
      {
        ...deal,
        contentType: 'sales:contract',
        detailPath: (id: string) => `/sales/contracts/${id}`,
        tabs: [termsTab],
      },
      // Its page opens on Summary and leaves Terms to the panel.
      {
        ...deal,
        contentType: 'sales:invoice',
        detailPath: (id: string) => `/sales/invoices/${id}`,
        tabs: [notesTab, { ...termsTab, panelOnly: true }, summaryTab],
        pageTab: 'summary',
      },
      // Not the plugin's own type, and a page outside the plugin's: both left out.
      { ...deal, contentType: 'shop:order' },
      { ...deal, contentType: 'sales:quote', detailPath: (id: string) => `/contacts/${id}` },
    ],
    relationTabs: [
      {
        name: 'deals',
        title: 'Deals',
        icon: Icon,
        hosts: ['tasks:task'],
        component: DealsTab,
        // Three deals, of which it reads the latest two.
        related: ({ customerIds }: TRelationTabProps) => ({
          queryKey: ['deals-of', customerIds],
          queryFn: async () => ({
            total: 3,
            records: ['d1', 'd2'].map((id) => ({
              contentType: 'sales:deal',
              contentId: id,
              title: `Deal number ${id}`,
              status: 'Open',
            })),
          }),
        }),
        draft: () => ({ contentType: 'sales:deal', defaults: { stageId: 's7' } }),
      },
      {
        name: 'broken',
        title: 'Broken deals',
        icon: Icon,
        hosts: ['tasks:task'],
        component: DealsTab,
        related: () => {
          throw new Error('no count');
        },
      },
      {
        name: 'loans',
        title: 'Loans',
        icon: Icon,
        hosts: ['tasks:task'],
        component: DealsTab,
      },
      // Names no hosts: customers and companies only.
      { name: 'quotes', title: 'Quotes', icon: Icon, component: DealsTab },
    ],
  },
  'hr_ui/config': {
    name: 'hr',
    path: 'hr',
    checkAccess: async () => false,
    recordTypes: [{ ...deal, contentType: 'hr:employee', detailPath: (id: string) => `/hr/${id}` }],
    relationTabs: [{ name: 'employees', title: 'Employees', icon: Icon, component: DealsTab }],
  },
};

let root: Root | undefined;

export const setUpPlugins = async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubEnv(
    'PUBLIC_PLUGINS',
    ['tasks_ui', 'sales_ui', 'hr_ui']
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

/** What a picker gets from a draft it opened: the saved deal's id. */
export const pickedDeal = vi.fn<(id: string) => void>();

/**
 * A plugin's list: it opens a draft deal in a stage, one a picker picks once saved, a contract
 * on a tab, and saved deals.
 */
const DealsList = () => {
  const { open, openNew } = useOpenRecord();

  return [
    createElement(
      'button',
      { key: 'new', type: 'button', onClick: () => openNew('sales:deal', { stageId: 's1' }) },
      'Add deal',
    ),
    createElement(
      'button',
      {
        key: 'pick',
        type: 'button',
        onClick: () => openNew('sales:deal', { stageId: 's1' }, pickedDeal),
      },
      'Pick a new deal',
    ),
    ...['terms', 'notes'].map((tab) =>
      createElement(
        'button',
        {
          key: tab,
          type: 'button',
          onClick: () => open({ contentType: 'sales:contract', contentId: 'k1', tab }),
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
          onClick: () => open({ contentType: 'sales:deal', contentId: id }),
        },
        `Open ${id}`,
      ),
    ),
  ];
};

/** The plugin's route for a deal's own page. */
const DealPage = () =>
  createElement(RecordPage, { contentType: 'sales:deal', contentId: useParams().id ?? '' });

/** The plugin's route for an invoice's own page. */
const InvoicePage = () =>
  createElement(RecordPage, { contentType: 'sales:invoice', contentId: useParams().id ?? '' });

/** A deal's page in its pipeline: closing it goes back to that pipeline's deals. */
const PipelineDealPage = () => {
  const { pipelineId = '', id = '' } = useParams();

  return createElement(RecordPage, {
    contentType: 'sales:deal',
    contentId: id,
    listPath: `/sales/pipelines/${pipelineId}`,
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
          createElement(Route, { path: '/sales/deals/:id', element: createElement(DealPage) }),
          createElement(Route, {
            path: '/sales/invoices/:id',
            element: createElement(InvoicePage),
          }),
          createElement(Route, {
            path: '/sales/pipelines/:pipelineId/deals/:id',
            element: createElement(PipelineDealPage),
          }),
          createElement(Route, { path: '*', element: createElement(DealsList) }),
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

/** A line of the Related list, by its name; its text goes on with its count. */
export const relation = (container: HTMLElement, name: string) =>
  [...container.querySelectorAll('li > div > button')].find((line) =>
    line.textContent?.startsWith(name),
  );

export const address = (container: HTMLElement) => container.querySelector('output')?.textContent;

export const panel = (container: HTMLElement) =>
  container.querySelector('[data-record-side-panel]')?.textContent ?? '';

export const tabNames = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-panel-tab]')].map((tab) => tab.textContent);

export const selectedTab = (container: HTMLElement) =>
  container.querySelector('[data-panel-tab][aria-selected="true"]')?.textContent;
