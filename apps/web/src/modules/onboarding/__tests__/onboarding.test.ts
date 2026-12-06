// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createStore, Provider } from 'jotai';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { i18n, i18nReady } from '~/i18n';
import { MainOnboarding } from '../MainOnboarding';
import { onboardingStepState, onboardingThreadState } from '../state/onboardingState';

const state = vi.hoisted(() => ({
  hasPassword: false,
  saas: true,
  providers: [] as { provider: string; label: string }[],
  memories: [] as { id: string }[],
  orgSkills: [] as { id: string }[],
  tags: [] as { id: string }[],
  calls: [] as { method: string; path: string; body: unknown }[],
}));

vi.mock('~/modules/auth/session', () => ({
  useSession: () => ({
    user: {
      id: 'u1',
      email: 'owner@acme.test',
      fullName: null,
      username: null,
      avatarUrl: null,
      role: 'owner',
      onboardedAt: null,
    },
    organization: { name: 'Acme' },
    permissions: [],
    hasPassword: state.hasPassword,
  }),
  useCan: () => () => true,
  useSessionQuery: () => ({ refetch: () => Promise.resolve() }),
}));

const GETS: Record<string, () => unknown> = {
  '/core/v1/plan': () => ({ saas: state.saas }),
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
  '/core/v1/customers': () => ({ data: [{ id: 'c1' }] }),
  '/core/v1/assistant/settings': () => ({ defaultProvider: null, defaultModel: null }),
  '/core/v1/assistant/appearance': () => ({ body: 'circle', color: 'ink', expression: 'neutral' }),
};

const POSTS: Record<string, () => unknown> = {
  '/core/v1/auth/onboarded': () => ({ ok: true }),
  '/core/v1/assistant/send': () => ({ threadId: 'thread-1' }),
  '/core/v1/users/u1': () => ({ id: 'u1' }),
};

const handleFetch = async (request: Request) => {
  const { pathname } = new URL(request.url);
  const text = request.method === 'GET' ? '' : await request.text();

  state.calls.push({
    method: request.method,
    path: pathname,
    body: text ? JSON.parse(text) : undefined,
  });

  const answer = (request.method === 'GET' ? GETS : POSTS)[pathname];

  if (answer) return Response.json(answer());

  return Response.json({ data: [] });
};

const callsTo = (path: string) =>
  state.calls.filter((call) => call.path === `/core/v1${path}`).map((call) => call.body);

let root: Root | undefined;

const render = async () => {
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);

  const store = createStore();

  store.set(onboardingStepState, 1);
  store.set(onboardingThreadState, null);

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
              { initialEntries: ['/welcome'] },
              createElement(MainOnboarding),
            ),
          ),
        ),
      ),
    );
  });
};

const button = (name: string) =>
  [...document.querySelectorAll('button')].find((element) => element.textContent?.trim() === name);

const click = async (name: string) => {
  await vi.waitFor(() => expect(button(name)).toBeDefined());
  await act(async () => {
    button(name)?.click();
  });
};

const text = () => document.body.textContent ?? '';

const readinessRows = () =>
  [...document.querySelectorAll('li[data-done]')].map((row) => row.textContent);

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('fetch', handleFetch);
  await i18nReady;
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  Object.assign(state, {
    hasPassword: false,
    saas: true,
    providers: [],
    memories: [],
    orgSkills: [],
    tags: [],
    calls: [],
  });
});

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

describe('a SaaS owner arriving without a password', () => {
  it('lands on Essentials with one name field, no password, avatar URL or username walls', async () => {
    await render();

    await vi.waitFor(() => expect(text()).toContain('Welcome to Acme'));
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(document.querySelector('input[placeholder="https://"]')).toBeNull();
    expect(text()).not.toContain('Username');
    expect(text()).not.toContain('Last name');
    expect(document.querySelector<HTMLInputElement>('input[autocomplete="name"]')?.value).toBe(
      'owner',
    );
    expect(document.querySelectorAll('[aria-pressed]')).toHaveLength(3);
  });

  it('finishes onboarding at once from Skip to workspace, without example data', async () => {
    await render();
    await click('Skip to workspace');

    await vi.waitFor(
      () => expect(callsTo('/auth/onboarded')).toEqual([{ exampleData: false, language: 'en' }]),
      { timeout: 500 },
    );
    expect(callsTo('/users/u1')).toEqual([]);
  });
});

describe('a self-hosted member without a password', () => {
  it('sets a password first', async () => {
    state.saas = false;
    await render();

    await vi.waitFor(() => expect(text()).toContain('Set your password'));
    expect(document.querySelectorAll('input[type="password"]')).toHaveLength(2);
  });
});

describe('without an AI provider', () => {
  it('opens the workspace from Essentials with the profile saved and example data on', async () => {
    await render();

    await vi.waitFor(() => expect(text()).toContain('Add starter example data'));
    expect(text()).toContain('Invite teammates');
    expect(text()).not.toContain('AI setup');

    await click('Open workspace');

    await vi.waitFor(() =>
      expect(callsTo('/auth/onboarded')).toEqual([{ exampleData: true, language: 'en' }]),
    );
    expect(callsTo('/users/u1')).toEqual([
      { fullName: 'owner', firstName: 'owner', lastName: null, username: 'owner' },
    ]);
  });
});

describe('with an AI provider', () => {
  it('continues to the AI studio, where a focus card sends the setup prompt and the checklist follows live counts', async () => {
    state.providers = [{ provider: 'erxes', label: 'erxes AI' }];
    state.memories = [{ id: 'm1' }, { id: 'm2' }];
    state.tags = [{ id: 't1' }, { id: 't2' }, { id: 't3' }];
    await render();

    await vi.waitFor(() => expect(text()).toContain('AI setup'));
    await click('Continue');

    await vi.waitFor(() => expect(text()).toContain('Tell me about Acme'), { timeout: 10_000 });
    expect(text()).toContain('Customer Support');
    expect(text()).toContain('E-commerce');
    expect(text()).toContain('Agency & Services');

    await vi.waitFor(() =>
      expect(readinessRows()).toEqual([
        'Profile & theme',
        'Business context in memory2',
        'Customer tags ready3',
      ]),
    );

    const focus = [...document.querySelectorAll('button')].find((element) =>
      element.textContent?.startsWith('Sales & CRM'),
    );

    await act(async () => {
      focus?.click();
    });

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(1));

    const [sent] = callsTo('/assistant/send');
    const prompt = JSON.stringify(sent);

    expect(prompt).toContain('Set up Acme for me now');
    expect(prompt).toContain('Sales & CRM: Leads, deals & follow-ups');
    expect(prompt).toContain('business_profile');
  });
});
