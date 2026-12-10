import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createStore, Provider } from 'jotai';
import { RESET } from 'jotai/utils';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v7';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, vi } from 'vite-plus/test';
import { z } from 'zod';
import { i18n, i18nReady } from '~/i18n';
import { AssistantHost } from '~/modules/assistant/AssistantHost';
import {
  assistantActiveTabState,
  assistantOpenState,
  assistantTabsState,
} from '~/modules/assistant/assistantState';
import { MainOnboarding } from '../MainOnboarding';
import {
  type OnboardingStep,
  onboardingStepState,
  onboardingWhoState,
} from '../state/onboardingState';
import { answer, click, heading } from './onboardingActions';
import { OPENAI } from './onboardingFixtures';
import { pluginAnswers } from './onboardingPlugins';
import { stubbed } from './sessionStub';

export {
  answer,
  button,
  checked,
  click,
  heading,
  nameInput,
  pick,
  pressEnterOn,
  stepLabel,
  stepNames,
  submit,
  text,
  type,
} from './onboardingActions';

const fresh = () => ({
  saas: true,
  providers: [] as { provider: string; label: string }[],
  providersHang: false,
  providersGate: null as Promise<void> | null,
  planGate: null as Promise<void> | null,
  aiKeyRefused: false,
  failing: new Set<string>(),
  onboardedAt: null as string | null,
  emailUpdates: true,
  inviteRefused: new Set<string>(),
  inviteGate: null as Promise<void> | null,
  profileGate: null as Promise<void> | null,
  sessionGate: null as Promise<void> | null,
  memoryGate: null as Promise<void> | null,
  calls: [] as { method: string; path: string; body: unknown }[],
});

export const state = fresh();

export const AI = { provider: 'erxes', label: 'erxes AI' };

const GETS: Record<string, (query: URLSearchParams) => unknown> = {
  '/core/v1/plan': () => ({ saas: state.saas }),
  '/core/v1/plugins': () => pluginAnswers(),
  '/core/v1/auth/me': () => ({
    user: { id: 'u1', email: 'owner@acme.test', role: 'owner', onboardedAt: state.onboardedAt },
    organization: { id: 'o1', name: 'Acme' },
    permissions: [],
    hasPassword: false,
  }),
  '/core/v1/assistant/providers': () => ({ data: state.providers, locked: false }),
  '/core/v1/integrations': () => ({ data: [OPENAI] }),
  '/core/v1/assistant/settings': () => ({ defaultProvider: null, defaultModel: null }),
  '/core/v1/assistant/models': () => ({
    data: state.providers.map(({ provider }) => ({
      provider,
      error: null,
      models: [{ id: 'model-a', family: 'a', name: 'Model A', recommended: true, thinking: null }],
    })),
  }),
  '/core/v1/assistant/appearance': () => ({ body: 'circle', color: 'ink', expression: 'neutral' }),
  '/core/v1/notifications/settings': () => notificationSettings(),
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

const notificationSettings = () => ({ groups: [], email: state.emailUpdates, browser: false });

const Change = z.object({ email: z.boolean().optional() });

const StartPage = z.object({ startPage: z.string().nullable() });

const WRITES: Record<string, (body: unknown) => unknown> = {
  '/core/v1/auth/onboarded': () => ({ ok: true }),
  '/core/v1/users/u1': () => ({ id: 'u1', fullName: 'owner', onboardedAt: null }),
  '/core/v1/assistant/memories': () => ({ id: 'memory-1' }),
  '/core/v1/auth/appearance': (body) => {
    stubbed.startPage = StartPage.parse(body).startPage;

    return body;
  },
  '/core/v1/notifications/settings': (body) => {
    state.emailUpdates = Change.parse(body).email ?? state.emailUpdates;

    return notificationSettings();
  },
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

const respond = (method: string, pathname: string, body: unknown, query: URLSearchParams) => {
  if (state.failing.has(pathname)) return failure(500, 'INTERNAL_SERVER_ERROR');

  if (pathname === '/core/v1/assistant/providers' && state.providersHang) {
    return new Promise<Response>(() => undefined);
  }

  if (method === 'POST' && pathname === '/core/v1/users') return invited(body);

  if (method === 'POST' && pathname === '/core/v1/integrations/openai/connections')
    return connectAi();

  if (method === 'GET') {
    const known = GETS[pathname];

    return Response.json(known ? known(query) : { data: [] });
  }

  const write = WRITES[pathname];

  return Response.json(write ? write(body) : { data: [] });
};

const handleFetch = async (request: Request) => {
  const { pathname, searchParams } = new URL(request.url);
  const text = request.method === 'GET' ? '' : await request.text();
  const body: unknown = text ? JSON.parse(text) : undefined;

  state.calls.push({ method: request.method, path: pathname, body });

  if (pathname === '/core/v1/assistant/providers') await state.providersGate;

  if (pathname === '/core/v1/plan') await state.planGate;

  if (pathname === '/core/v1/users/u1') await state.profileGate;

  if (pathname === '/core/v1/auth/me') await state.sessionGate;

  if (pathname === '/core/v1/assistant/memories') await state.memoryGate;

  return respond(request.method, pathname, body, searchParams);
};

export const callsTo = (path: string) =>
  state.calls.filter((call) => call.path === `/core/v1${path}`).map((call) => call.body);

export const writesTo = (path: string) =>
  state.calls
    .filter((call) => call.path === `/core/v1${path}` && call.method !== 'GET')
    .map((call) => call.body);

export const toStart = async (who = 'Store') => {
  await click('Continue');
  await answer(who);
  await vi.waitFor(() => expect(heading()).toBe('Where should erxes open first?'));
};

const SCOPES = ['o1:u1', 'o1:u2'];

export const remember = (scope: string, step: OnboardingStep) => {
  createStore().set(onboardingStepState(scope), step);
};

export const savedStep = (scope: string) => {
  onboardingStepState.remove(scope);

  return createStore().get(onboardingStepState(scope));
};

const forget = () => {
  const store = createStore();

  for (const scope of SCOPES) {
    store.set(onboardingStepState(scope), RESET);
    store.set(onboardingWhoState(scope), RESET);
  }

  store.set(assistantOpenState, RESET);
  store.set(assistantTabsState, RESET);
  store.set(assistantActiveTabState, RESET);
};

const Home = () =>
  createElement('div', null, createElement('main', null, 'Home'), createElement(AssistantHost));

const Sent = z.object({
  message: z.object({
    parts: z.array(z.object({ type: z.string(), text: z.string().optional() })),
  }),
});

export const sentToAssistant = () =>
  writesTo('/assistant/send').map(
    (body) => Sent.parse(body).message.parts.find((part) => part.type === 'text')?.text,
  );

export const home = () => document.querySelector('main')?.textContent;

export const assistantPanel = () => {
  const panel = document.getElementById('assistant-panel');

  return panel && !panel.hidden ? panel : null;
};

export const composerFocused = () => document.activeElement?.tagName === 'TEXTAREA';

export const starters = () =>
  [...(assistantPanel()?.querySelectorAll('ul[aria-label="Suggestions"] button') ?? [])].map(
    (each) => each.textContent,
  );

export const phoneWidth = () => {
  const real = window.matchMedia.bind(window);

  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    real(query.replace('min-width', 'max-width')),
  );
};

let root: Root | undefined;

export let queryClient = new QueryClient();

const loadPage = () => {
  for (const scope of SCOPES) {
    onboardingStepState.remove(scope);
    onboardingWhoState.remove(scope);
  }
};

export const render = async (page: ReactElement = createElement(MainOnboarding)) => {
  const container = document.createElement('div');

  loadPage();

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
                NuqsAdapter,
                null,
                createElement(
                  Routes,
                  null,
                  createElement(Route, { path: '/welcome', element: page }),
                  createElement(Route, { path: '/', element: createElement(Home) }),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  });
};

export const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

const hold = (
  gate: 'inviteGate' | 'profileGate' | 'providersGate' | 'sessionGate' | 'memoryGate' | 'planGate',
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

export const holdMemory = () => hold('memoryGate');

export const holdPlan = () => hold('planGate');

export const setUp = async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('fetch', handleFetch);
  await i18nReady;
  await i18n.changeLanguage('en');
};

export const reset = () => {
  forget();
  stubbed.startPage = null;
  Object.assign(state, fresh());
};

export const unmount = () => {
  vi.restoreAllMocks();
  act(() => root?.unmount());
  document.body.innerHTML = '';
};
