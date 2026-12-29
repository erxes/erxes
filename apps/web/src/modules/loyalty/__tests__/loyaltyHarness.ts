import type { LoyaltyBalance, LoyaltyEntry, LoyaltyProgram } from '@erxes/core-contract';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'erxes-ui';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v7';
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { BrowserRouter } from 'react-router-dom';
import { expect, vi } from 'vite-plus/test';

// Core's loyalty API as the screens call it: each test sets the answers and reads the requests
// the page made. The signed-in member's permissions are `member`'s.

const NOW = '2026-12-01T08:00:00.000Z';

const ALL = new Set(['loyalty.view', 'loyalty.manage', 'loyalty.adjust']);

/** What the signed-in member may do (`useCan`); a test narrows it. */
export const member = { can: (action: string) => ALL.has(action) };

/** The session `useSession` gives: an organisation in tögrög, in Ulaanbaatar's time. */
export const SESSION = {
  organization: { currency: 'MNT', timezone: 'Asia/Ulaanbaatar', country: 'MN' },
  user: { id: 'member-owner-00001' },
};

/** Bat, a customer, whose points the tests show. */
export const BAT_ID = 'customer-bat-00001';

export const program = (fields: Partial<LoyaltyProgram> = {}): LoyaltyProgram => ({
  id: 'program-bonus-0001',
  name: 'Bonus points',
  pointValue: 100,
  plugins: [],
  expiryMonths: null,
  tiers: [],
  tierWindowMonths: null,
  archivedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
  ...fields,
});

export const balance = (fields: Partial<LoyaltyBalance> = {}): LoyaltyBalance => ({
  programId: 'program-bonus-0001',
  ownerType: 'customer',
  ownerId: BAT_ID,
  balance: 0,
  earnedLifetime: 0,
  tier: null,
  lastActivityAt: null,
  nextExpiry: null,
  ...fields,
});

export const entry = (fields: Partial<LoyaltyEntry> = {}): LoyaltyEntry => ({
  id: 'entry-000000000001',
  programId: 'program-bonus-0001',
  ownerType: 'customer',
  ownerId: BAT_ID,
  kind: 'earn',
  amount: 100,
  expiresAt: null,
  reversesId: null,
  source: 'core',
  dedupeKey: null,
  targetType: null,
  targetId: null,
  note: null,
  createdBy: null,
  createdAt: NOW,
  ...fields,
});

/** One page of a keyset list holding `data`; `endCursor` says another page follows. */
export const page = <T>(data: T[], endCursor: string | null = null) => ({
  data,
  pageInfo: {
    hasNextPage: endCursor !== null,
    hasPreviousPage: false,
    startCursor: null,
    endCursor,
  },
});

/** A request the page made: its method, its path under /core/v1, its query and JSON body. */
interface Call {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
}

const calls: Call[] = [];

/** Each answer by `<method> <path>`: what core sends, now or later, or a Response for a refusal. */
export const answers = new Map<string, (call: Call) => unknown>();

/** A refusal as core sends it, with the code the page branches on. */
export const refusal = (status: number, code: string, message: string, data?: unknown) =>
  Response.json({ defined: true, code, status, message, data }, { status });

const bodyOf = async (request: Request): Promise<unknown> => {
  const text = await request.text();

  return text ? JSON.parse(text) : undefined;
};

/** Core's answers through `fetch`, and the plain lookups every page makes. */
export const serve = () => {
  answers.set('GET /plugins', () => ({ data: [] }));
  answers.set('GET /users', () => page([]));
  vi.stubGlobal('fetch', async (request: Request) => {
    const url = new URL(request.url);

    const call = {
      method: request.method,
      path: url.pathname.replace(/^\/core\/v1/, ''),
      query: url.searchParams,
      body: await bodyOf(request),
    };

    calls.push(call);

    const answer = answers.get(`${call.method} ${call.path}`);

    if (!answer) return Response.json({ code: 'NOT_FOUND', message: 'Not found' }, { status: 404 });

    const result = await answer(call);

    return result instanceof Response ? result : Response.json(result);
  });
};

/** The requests made to `<method> <path>`. */
export const callsTo = (method: string, path: string) =>
  calls.filter((call) => call.method === method && call.path === path);

let root: Root | undefined;

/**
 * React's test mode, quiet expected errors, and the words and `pages` loaded before the first
 * test: loading them cold is slow while every file runs at once.
 */
export const setUp = async (...pages: Promise<unknown>[]) => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);

  const { i18n, i18nReady } = await import('~/i18n');

  await i18nReady;
  await Promise.all([i18n.loadNamespaces('settings'), ...pages]);
};

export const reset = () => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
  calls.length = 0;
  answers.clear();
  member.can = (action) => ALL.has(action);
};

/** `routes` at `path`, inside web's router, providers and toasts, once `text` shows. */
export const mount = async (path: string, text: string, routes: ReactNode) => {
  const { i18n } = await import('~/i18n');
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);
  window.history.replaceState(null, '', path);

  const app = createElement(
    BrowserRouter,
    null,
    createElement(NuqsAdapter, null, routes, createElement(Toaster)),
  );

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  await act(async () => {
    root?.render(
      createElement(QueryClientProvider, { client }, createElement(I18nextProvider, { i18n }, app)),
    );
  });
  // Lazy parts (the number mask, the pickers) load on the first render.
  await vi.waitFor(() => expect(document.body.textContent).toContain(text), { timeout: 5000 });

  return container;
};

/** Waits until the page says `text`, anywhere: in a toast, a sheet or a field's message. */
export const shows = (text: string) =>
  vi.waitFor(() => expect(document.body.textContent).toContain(text), { timeout: 5000 });

/** The button or link whose text or name is `name`, anywhere on the page or in a sheet. */
export const control = (name: string, selector = 'button') =>
  [...document.body.querySelectorAll<HTMLElement>(selector)].find(
    (element) =>
      element.textContent?.trim() === name || element.getAttribute('aria-label') === name,
  );

export const click = async (element: HTMLElement | undefined) => {
  if (!element) throw new Error('Nothing to click');

  await act(async () => element.click());
};

/** Types into a text box or text area as the member would. */
export const typeText = async (element: Element | null | undefined, text: string) => {
  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
    throw new Error('Not a text box');
  }

  // React tracks the value it last set; the native setter goes around it, as typing does.
  const kind = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;

  await act(async () => {
    element.focus();
    Object.getOwnPropertyDescriptor(kind.prototype, 'value')?.set?.call(element, text);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

/** The control labelled `label`, by its label element or its own `aria-label`. */
export const field = (label: string) => {
  const labelled = [...document.body.querySelectorAll('label')].find(
    (element) => element.textContent?.replace(' *', '').trim() === label,
  );

  const id = labelled?.getAttribute('for');

  return id ? document.getElementById(id) : document.body.querySelector(`[aria-label="${label}"]`);
};

/** Waits for the number boxes' mask, which loads on first use: a read-only box holds its place. */
export const masked = () =>
  vi.waitFor(() => expect(document.querySelector('input[readonly]')).toBeNull(), {
    timeout: 5000,
  });
