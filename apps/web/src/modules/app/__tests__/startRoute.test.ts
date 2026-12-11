// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { i18nReady } from '~/i18n';
import { paths } from '~/lib/paths';
import { StartRoute } from '../StartRoute';

const member = { startPage: null as string | null, permissions: ['contacts.view'] };

vi.mock('~/modules/auth/session', () => ({
  useSession: () => ({
    appearance: { startPage: member.startPage },
    permissions: member.permissions,
  }),
  useCan: () => (action: string) => member.permissions.includes(action),
}));

let root: Root | undefined;

const page = (name: string) => createElement('main', null, name);

const GoHome = () => {
  const navigate = useNavigate();

  return createElement('button', { onClick: () => void navigate(paths.home) }, 'Home link');
};

const open = async (path: string) => {
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);

  await act(async () => {
    root?.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
        createElement(
          MemoryRouter,
          { initialEntries: [path] },
          createElement(
            Routes,
            null,
            createElement(Route, {
              path: '/',
              element: createElement(StartRoute, { home: page('Home') }),
            }),
            createElement(Route, {
              path: '/contacts',
              element: createElement('div', null, page('Contacts'), createElement(GoHome)),
            }),
            createElement(Route, { path: '/automations', element: page('Automations') }),
          ),
        ),
      ),
    );
  });
};

const shown = () => document.querySelector('main')?.textContent;

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('fetch', () => Promise.resolve(Response.json({ data: [] })));
  await i18nReady;
});

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
  Object.assign(member, { startPage: null, permissions: ['contacts.view'] });
});

describe('opening erxes', () => {
  it('lands on the member’s start page', async () => {
    member.startPage = 'contacts';
    await open('/');

    await vi.waitFor(() => expect(shown()).toBe('Contacts'));
  });

  it('shows Home without a start page', async () => {
    await open('/');

    await vi.waitFor(() => expect(shown()).toBe('Home'));
  });

  it('shows Home when the member’s role no longer opens the start page', async () => {
    member.startPage = 'automations';
    await open('/');

    await vi.waitFor(() => expect(shown()).toBe('Home'));
  });

  it('still lets the member go Home from inside the app', async () => {
    member.startPage = 'contacts';
    await open('/contacts');
    await act(async () => {
      document.querySelector('button')?.click();
    });

    await vi.waitFor(() => expect(shown()).toBe('Home'));
  });
});
