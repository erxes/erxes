import type { AssistantPageAction } from '@erxes/core-contract';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'erxes-ui';
import { createStore, Provider } from 'jotai';
import { RESET } from 'jotai/utils';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v7';
import { act, createElement, useSyncExternalStore } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { vi } from 'vite-plus/test';
import { i18n, i18nReady } from '~/i18n';
import { paths } from '~/lib/paths';
import { AssistantHost } from '../AssistantHost';
import { assistantOpenState } from '../assistantState';
import { PageActionCard } from '../PageActionCard';
import { CustomerForm } from './CustomerForm';

const listeners = new Set<() => void>();

const page = { companiesReady: true };

export const setCompaniesReady = (ready: boolean) =>
  act(() => {
    page.companiesReady = ready;
    listeners.forEach((listener) => listener());
  });

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

const Customers = () =>
  createElement(
    'main',
    null,
    createElement('h1', null, 'Customers'),
    createElement('button', { type: 'button' }, 'Filter'),
    createElement(Link, { to: paths.contacts.companies }, 'Companies'),
    createElement(CustomerForm),
  );

const Companies = () => {
  const ready = useSyncExternalStore(subscribe, () => page.companiesReady);

  return createElement(
    'main',
    null,
    ready ? createElement('button', { type: 'button' }, 'Add Company') : 'Loading',
  );
};

const Where = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  return createElement(
    'nav',
    null,
    createElement('output', null, pathname),
    createElement('button', { type: 'button', onClick: () => navigate(-1) }, 'Browser back'),
  );
};

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const RECTS: Record<string, Rect> = {
  Filter: { left: 900, top: 100, width: 40, height: 28 },
  Companies: { left: 20, top: 700, width: 100, height: 28 },
  Panel: { left: 600, top: 90, width: 400, height: 600 },
};

const DEFAULT_RECT = { left: 20, top: 100, width: 100, height: 28 };

const rectOf = (element: Element) => {
  const { left, top, width, height } =
    (element.id === 'assistant-panel' ? RECTS.Panel : RECTS[element.textContent ?? '']) ??
    DEFAULT_RECT;

  return new DOMRect(left, top, width, height);
};

let root: Root | undefined;

const store = createStore();

const answer = (request: Request) => {
  const { pathname } = new URL(request.url);

  if (pathname === '/core/v1/assistant/appearance')
    return Response.json({ body: 'circle', color: 'ink', expression: 'neutral' });

  if (pathname === '/core/v1/assistant/providers')
    return Response.json({ data: [], locked: false });

  return Response.json({ data: [] });
};

export const setUp = async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('fetch', async (input: Request) => answer(input));
  await i18nReady;
  await i18n.changeLanguage('en');
  await i18n.loadNamespaces(['assistant']);
  await Promise.all([
    import('../AssistantPanel'),
    import('../bloub/BloubAvatar'),
    import('../PageActions'),
  ]);
};

const stubScreen = (phone: boolean) => {
  const real = window.matchMedia.bind(window);
  const always = real('(min-width: 1px)');
  const never = real('(max-width: 1px)');

  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    query.includes('reduced-motion') || query.includes(phone ? 'max-width' : 'min-width')
      ? always
      : never,
  );
};

export const show = async (
  action: AssistantPageAction,
  { panelOpen = false, phone = false } = {},
) => {
  stubScreen(phone);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return rectOf(this);
  });
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
    const list = this.closest('[hidden]') ? [] : [rectOf(this)];

    return Object.assign(list, { item: (index: number) => list[index] ?? null });
  });
  store.set(assistantOpenState, panelOpen);

  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);

  const screen = [
    createElement(
      Routes,
      { key: 'page' },
      createElement(Route, { path: '/contacts/customers', element: createElement(Customers) }),
      createElement(Route, { path: '/contacts/companies', element: createElement(Companies) }),
    ),
    createElement(Where, { key: 'where' }),
    createElement(
      'aside',
      { key: 'chat', 'aria-label': 'Chat' },
      createElement(PageActionCard, { action, rowKey: crypto.randomUUID() }),
    ),
    createElement(AssistantHost, { key: 'assistant' }),
    createElement(Toaster, { key: 'toasts' }),
  ];

  await act(async () => {
    root?.render(
      createElement(
        Provider,
        { store },
        createElement(
          QueryClientProvider,
          { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
          createElement(
            I18nextProvider,
            { i18n },
            createElement(
              MemoryRouter,
              { initialEntries: ['/contacts/customers'] },
              createElement(NuqsAdapter, null, screen),
            ),
          ),
        ),
      ),
    );
  });
};

export const wait = (ms = 300) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

export const unmount = () => {
  act(() => root?.unmount());
  store.set(assistantOpenState, RESET);
  page.companiesReady = true;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
};

export const guide = () => document.querySelector<HTMLElement>('section[aria-label="Guide"]');

export const guideText = () => guide()?.textContent ?? null;

export const sheetEnd = () =>
  guide()?.closest<HTMLElement>('.reactour__popover')?.style.top === 'auto' ? 'bottom' : 'top';

export const cardX = () =>
  Number(
    /translate\((?<x>\d+)px/u.exec(
      guide()?.closest<HTMLElement>('.reactour__popover')?.style.transform ?? '',
    )?.groups?.x,
  );

export const resizeTo = async (width: number, height: number) => {
  vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(width);
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(height);
  await act(async () => window.dispatchEvent(new Event('resize')));
};

export const chat = () => document.querySelector<HTMLElement>('aside[aria-label="Chat"]');

export const chatButton = () => chat()?.querySelector('button') ?? null;

export const ticked = () => chatButton()?.querySelector('svg') !== null;

export const path = () => document.querySelector('output')?.textContent;

export const panelShown = () => {
  const panel = document.getElementById('assistant-panel');

  return panel !== null && !panel.hidden;
};

const named = (within: Element | null, name: string) =>
  [...(within?.querySelectorAll<HTMLElement>('button, a') ?? [])].find(
    (element) => (element.getAttribute('aria-label') ?? element.textContent) === name,
  );

const press = async (element: HTMLElement | undefined, name: string) => {
  if (!element) throw new Error(`no ${name} to press`);

  await act(async () => element.click());
  await wait();
};

export const pressInGuide = (name: string) => press(named(guide(), name), name);

export const pressOnPage = (name: string) => press(named(document.body, name), name);

export const start = () => press(chatButton() ?? undefined, 'chat card button');

export const pressKey = async (key: string) => {
  await act(async () => {
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }),
    );
  });
  await wait();
};

export const pressDim = async () => {
  await act(async () => {
    document
      .querySelector('svg mask')
      ?.closest('div')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await wait();
};
