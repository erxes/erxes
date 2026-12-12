// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createStore, Provider } from 'jotai';
import { act, createElement, Suspense } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v7';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { i18n, i18nReady } from '~/i18n';
import { AutomationsRoutes } from '../AutomationsRoutes';

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({
    user: { id: 'u1', email: 'owner@acme.test', role: 'owner' },
    organization: { id: 'o1', name: 'Acme' },
    permissions: [],
  }),
}));

const requested: string[] = [];

const handleFetch = (request: Request) => {
  const { pathname } = new URL(request.url);

  requested.push(pathname);

  if (pathname === '/core/v1/automations/deleted-one') {
    return Response.json(
      { defined: true, code: 'NOT_FOUND', status: 404, message: 'Automation not found' },
      { status: 404 },
    );
  }

  return Response.json({ data: [] });
};

const Where = () => createElement('output', null, useLocation().pathname);

let root: Root | undefined;

const open = async (path: string) => {
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);

  await act(async () => {
    root?.render(
      createElement(
        Provider,
        { store: createStore() },
        createElement(
          QueryClientProvider,
          { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
          createElement(
            I18nextProvider,
            { i18n },
            createElement(
              MemoryRouter,
              { initialEntries: [path] },
              createElement(
                NuqsAdapter,
                null,
                createElement(Where),
                createElement(
                  Suspense,
                  { fallback: null },
                  createElement(
                    Routes,
                    null,
                    createElement(Route, {
                      path: 'automations/*',
                      element: createElement(AutomationsRoutes),
                    }),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  });

  for (
    let tries = 0;
    tries < 60 && document.querySelector('output')?.textContent === path;
    tries++
  ) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  }
};

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('fetch', handleFetch);
  await i18nReady;
  await i18n.changeLanguage('en');
});

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
  requested.length = 0;
});

describe('an automation that was deleted', () => {
  it('opens the automations list instead of a dead page with a retry', async () => {
    await open('/automations/deleted-one');

    expect(requested).toContain('/core/v1/automations/deleted-one');
    expect(document.querySelector('output')?.textContent).toBe('/automations');
    expect(document.body.textContent).not.toContain('Automation not found');
  });
});
