import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createStore, Provider } from 'jotai';
import { RESET } from 'jotai/utils';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, vi } from 'vite-plus/test';
import { z } from 'zod';
import { i18n, i18nReady } from '~/i18n';
import { MainOnboarding } from '../MainOnboarding';
import { exampleDataChoiceState, setupAnswersState } from '../setup/answers';
import { onboardingStepState, onboardingThreadState } from '../state/onboardingState';
import { earlier, type Made, OPENAI, threadRow } from './onboardingFixtures';

export { earlier, made } from './onboardingFixtures';

const fresh = () => ({
  saas: true,
  providers: [] as { provider: string; label: string }[],
  providersHang: false,
  providersGate: null as Promise<void> | null,
  aiKeyRefused: false,
  memories: [] as Made[],
  orgSkills: [] as Made[],
  tags: [] as Made[],
  customers: [earlier('c1')],
  runFailure: null as { reason: string; detail: string } | null,
  connections: [] as { id: string; key: string; status: string }[],
  failing: new Set<string>(),
  onboardedAt: null as string | null,
  sendFailures: 0,
  inviteRefused: new Set<string>(),
  inviteGate: null as Promise<void> | null,
  profileGate: null as Promise<void> | null,
  sessionGate: null as Promise<void> | null,
  watchGate: null as Promise<void> | null,
  onWatch: null as (() => void) | null,
  missingThreads: new Set<string>(),
  calls: [] as { method: string; path: string; body: unknown }[],
});

export const state = fresh();

export const AI = { provider: 'erxes', label: 'erxes AI' };

const GETS: Record<string, () => unknown> = {
  '/core/v1/plan': () => ({ saas: state.saas }),
  '/core/v1/auth/me': () => ({
    user: { id: 'u1', email: 'owner@acme.test', role: 'owner', onboardedAt: state.onboardedAt },
    organization: { id: 'o1', name: 'Acme' },
    permissions: [],
    hasPassword: false,
  }),
  '/core/v1/assistant/providers': () => ({ data: state.providers, locked: false }),
  '/core/v1/assistant/memories': () => ({ data: state.memories, enabled: true }),
  '/core/v1/assistant/skills': () => ({
    personal: [],
    org: state.orgSkills,
    builtIn: [],
    plugin: [],
    canManageOrg: true,
  }),
  '/core/v1/tags': () => ({ data: state.tags }),
  '/core/v1/integrations/connections': () => ({ data: state.connections }),
  '/core/v1/integrations': () => ({ data: [OPENAI] }),
  '/core/v1/customers': () => ({ data: state.customers }),
  '/core/v1/assistant/settings': () => ({ defaultProvider: null, defaultModel: null }),
  '/core/v1/assistant/appearance': () => ({ body: 'circle', color: 'ink', expression: 'neutral' }),
};

const connectAi = () => {
  if (state.aiKeyRefused) return failure(400, 'GATEWAY_REFUSED');

  state.providers = [{ provider: 'openai', label: 'OpenAI' }];

  return Response.json(
    {
      id: 'conn-ai',
      key: 'openai',
      name: 'OpenAI',
      settings: {},
      status: 'active',
      ownerId: null,
      createdAt: '2026-12-07T00:00:00.000Z',
    },
    { status: 201 },
  );
};

const POSTS: Record<string, () => unknown> = {
  '/core/v1/auth/onboarded': () => ({ ok: true }),
  '/core/v1/assistant/send': () => ({ threadId: 'thread-1' }),
  '/core/v1/users/u1': () => ({ id: 'u1', fullName: 'owner', onboardedAt: null }),
};

const Invite = z.object({ email: z.string() });

const failure = (status: number, code: string) =>
  Response.json({ defined: false, code, status, message: code }, { status });

const invited = async (body: unknown) => {
  const { email } = Invite.parse(body);

  await state.inviteGate;

  return state.inviteRefused.has(email)
    ? failure(409, 'TAKEN')
    : Response.json({ id: email }, { status: 201 });
};

const refusedSend = () => {
  if (state.sendFailures === 0) return null;

  state.sendFailures -= 1;

  return failure(502, 'AGENT_RUN_FAILED');
};

const threadOf = (pathname: string) =>
  /^\/core\/v1\/assistant\/threads\/([^/]+)/.exec(pathname)?.[1];

const idleView = () => ({
  value: {
    entries: [],
    docs: state.runFailure ? { 'pi.live': { runFailure: state.runFailure } } : {},
  },
});

const watched = () => {
  state.onWatch?.();

  return new Response(`event: message\ndata: ${JSON.stringify(idleView())}\n\nevent: done\n\n`, {
    headers: { 'content-type': 'text/event-stream' },
  });
};

const answer = (method: string, pathname: string, body: unknown) => {
  if (state.failing.has(pathname)) return failure(500, 'INTERNAL_SERVER_ERROR');

  const thread = threadOf(pathname);

  if (thread && state.missingThreads.has(thread)) {
    return Response.json(
      { defined: true, code: 'NOT_FOUND', status: 404, message: 'Thread not found' },
      { status: 404 },
    );
  }

  if (thread && pathname.endsWith('/watch')) return watched();

  if (thread && method === 'GET') return Response.json(threadRow(thread));

  if (pathname === '/core/v1/assistant/providers' && state.providersHang) {
    return new Promise<Response>(() => undefined);
  }

  if (method === 'POST' && pathname === '/core/v1/users') return invited(body);

  if (method === 'POST' && pathname === '/core/v1/integrations/openai/connections')
    return connectAi();

  if (pathname === '/core/v1/assistant/send') {
    const refused = refusedSend();

    if (refused) return refused;
  }

  const known = (method === 'GET' ? GETS : POSTS)[pathname];

  return Response.json(known ? known() : { data: [] });
};

const handleFetch = async (request: Request) => {
  const { pathname } = new URL(request.url);
  const text = request.method === 'GET' ? '' : await request.text();
  const body: unknown = text ? JSON.parse(text) : undefined;

  state.calls.push({ method: request.method, path: pathname, body });

  if (pathname === '/core/v1/assistant/providers') await state.providersGate;

  if (pathname === '/core/v1/users/u1') await state.profileGate;

  if (pathname === '/core/v1/auth/me') await state.sessionGate;

  if (pathname.endsWith('/watch')) await state.watchGate;

  return answer(request.method, pathname, body);
};

export const callsTo = (path: string) =>
  state.calls.filter((call) => call.path === `/core/v1${path}`).map((call) => call.body);

const SCOPES = ['o1:u1', 'o1:u2'];

export const remember = (scope: string, step: 1 | 2, thread: string | null = null) => {
  const store = createStore();

  store.set(onboardingStepState(scope), step);
  store.set(onboardingThreadState(scope), thread);
};

const forget = () => {
  const store = createStore();

  for (const scope of SCOPES) {
    store.set(onboardingStepState(scope), RESET);
    store.set(onboardingThreadState(scope), RESET);
    store.set(setupAnswersState(scope), RESET);
    store.set(exampleDataChoiceState(scope), RESET);
  }
};

let root: Root | undefined;

export let queryClient = new QueryClient();

export const render = async (page: ReactElement = createElement(MainOnboarding)) => {
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  await act(async () => {
    root?.render(
      createElement(
        Provider,
        { store: createStore() },
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(
            I18nextProvider,
            { i18n },
            createElement(
              MemoryRouter,
              { initialEntries: ['/welcome'] },
              createElement(
                Routes,
                null,
                createElement(Route, { path: '/welcome', element: page }),
                createElement(Route, { path: '/', element: createElement('main', null, 'Home') }),
              ),
            ),
          ),
        ),
      ),
    );
  });
};

export const button = (name: string) =>
  [...document.querySelectorAll('button')].find((element) => element.textContent?.trim() === name);

export const click = async (name: string) => {
  await vi.waitFor(() => expect(button(name)).toBeDefined());
  await act(async () => {
    button(name)?.click();
  });
};

export const text = () => document.body.textContent ?? '';

export const readinessRows = () =>
  [...document.querySelectorAll('li[data-done]')].map((row) =>
    [...row.children]
      .filter((child) => !child.classList.contains('sr-only'))
      .map((child) => child.textContent)
      .join(''),
  );

export const nameInput = () =>
  document.querySelector<HTMLInputElement>('input[autocomplete="name"]');

export const type = async (element: Element | null, value: string) => {
  const prototype =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;

  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
    throw new Error('no field to type in');
  }

  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

export const submit = async (element: Element | null) => {
  await act(async () => {
    element?.closest('form')?.requestSubmit();
  });
};

export const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

const hold = (
  gate: 'inviteGate' | 'profileGate' | 'providersGate' | 'sessionGate' | 'watchGate',
) => {
  const waiting: (() => void)[] = [];

  state[gate] = new Promise<void>((resolve) => {
    waiting.push(resolve);
  });

  return () =>
    act(async () => {
      for (const release of waiting) release();
    });
};

export const holdInvites = () => hold('inviteGate');

export const holdProfile = () => hold('profileGate');

export const holdProviders = () => hold('providersGate');

export const holdSession = () => hold('sessionGate');

export const holdWatch = () => hold('watchGate');

export const FIRST_QUESTION = 'What does Acme do?';

export const choose = async (label: string) => {
  const option = [...document.querySelectorAll('button')].find((element) =>
    element.textContent?.startsWith(label),
  );

  await act(async () => {
    option?.click();
  });
};

export const setUpWorkspace = async () => {
  await choose('Sales & CRM');
  await click('Continue');
  await choose('Nowhere yet');
  await click('Continue');
  await click('Set up my workspace');
};

export const setUp = async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('fetch', handleFetch);
  await i18nReady;
  await i18n.changeLanguage('en');
};

export const reset = () => {
  forget();
  Object.assign(state, fresh());
};

export const unmount = () => {
  vi.restoreAllMocks();
  act(() => root?.unmount());
  document.body.innerHTML = '';
};
