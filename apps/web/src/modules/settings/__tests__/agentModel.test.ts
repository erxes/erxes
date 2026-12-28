// @vitest-environment happy-dom
import { act, createElement, Fragment } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { automationOf, button, directReplies, EMPLOYEE, fill, LAST_PAGE, press } from './employee';
import { mount, setUpSettings, unmount } from './settingsHarness';

const member = { manages: true };

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async () => ({}),
}));

vi.mock('~/modules/auth/session', () => ({
  useCan: () => (action: string) => action !== 'assistant.manage' || member.manages,
  useSession: () => ({
    organization: { country: 'MN', currency: 'MNT', timezone: 'Asia/Ulaanbaatar' },
    user: { id: 'user-1', fullName: 'Saraa Bold' },
    permissions: [],
  }),
}));

const PAGE = `/ai-team/${EMPLOYEE.id}`;

/** Another employee with the same name and brief. */
const TWIN = { ...EMPLOYEE, id: 'agent-2', userId: 'user-10' };

const TWIN_PAGE = `/ai-team/${TWIN.id}`;

const TWO_PROVIDERS = [
  {
    provider: 'openai',
    label: 'OpenAI',
    error: null,
    models: [{ id: 'gpt-5', family: 'gpt', name: 'GPT-5', recommended: true, thinking: null }],
  },
  {
    provider: 'anthropic',
    label: 'Anthropic',
    error: null,
    models: [
      {
        id: 'claude-sonnet-4',
        family: 'claude',
        name: 'Claude Sonnet 4',
        recommended: true,
        thinking: null,
      },
    ],
  },
];

const server = {
  agent: {
    ...EMPLOYEE,
    runsOn: { provider: 'openai', model: 'gpt-5' },
  } as Record<string, unknown>,
  models: TWO_PROVIDERS as unknown[],
  planPending: false,
  worksFail: false,
  workflows: [] as unknown[],
  saved: [] as Record<string, unknown>[],
};

const ANSWERS: Record<string, () => unknown> = {
  ...directReplies,
  [`/core/v1/agents/${EMPLOYEE.id}`]: () => server.agent,
  [`/core/v1/agents/${TWIN.id}`]: () => TWIN,
  '/core/v1/agents': () => ({ data: [server.agent] }),
  '/core/v1/plugins': () => ({ data: [] }),
  [`/core/v1/users/${EMPLOYEE.userId}`]: () => ({
    id: EMPLOYEE.userId,
    kind: 'agent',
    role: 'sales',
  }),
  '/core/v1/roles': () => ({ data: [{ key: 'sales', name: 'Sales', permissions: [] }] }),
  '/core/v1/permissions': () => ({ data: [] }),
  '/core/v1/assistant/providers': () => ({
    data: [
      { provider: 'openai', label: 'OpenAI' },
      { provider: 'anthropic', label: 'Anthropic' },
    ],
    locked: false,
  }),
  '/core/v1/assistant/models': () => ({ data: server.models }),
  '/core/v1/assistant/works/given': () => ({ data: [], pageInfo: LAST_PAGE }),
  '/core/v1/automations': () => ({ data: server.workflows }),
  '/core/v1/saas/plan': () => ({ saas: false, aiLocked: false }),
  '/core/v1/portals': () => ({ data: [] }),
};

const answer = async (request: Request) => {
  const { pathname } = new URL(request.url);

  if (pathname === '/core/v1/saas/plan' && server.planPending) {
    return new Promise<Response>(() => undefined);
  }

  if (pathname === '/core/v1/assistant/works/given' && server.worksFail) {
    return Response.json(
      { defined: true, code: 'LIMIT_EXCEEDED', status: 400, message: 'Works are down', data: {} },
      { status: 400 },
    );
  }

  if (request.method === 'PATCH' && pathname === `/core/v1/agents/${EMPLOYEE.id}`) {
    const body = z.record(z.string(), z.unknown()).parse(await request.json());

    server.saved.push(body);
    server.agent = {
      ...server.agent,
      ...body,
      runsOn:
        typeof body.provider === 'string' && typeof body.model === 'string'
          ? { provider: body.provider, model: body.model }
          : server.agent.runsOn,
    };

    return Response.json(server.agent);
  }

  const reply = ANSWERS[pathname];

  return reply
    ? Response.json(reply())
    : Response.json({ code: 'NOT_FOUND', message: 'Not found' }, { status: 404 });
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', answer);
  await Promise.all([
    import('../agents/AgentPage'),
    import('../agents/AgentSettingsTabs'),
    import('../agents/EmployeeProfile'),
  ]);
}, 30_000);

beforeEach(() => {
  member.manages = true;
  Object.assign(server, {
    agent: { ...EMPLOYEE, runsOn: { provider: 'openai', model: 'gpt-5' } },
    models: TWO_PROVIDERS,
    planPending: false,
    worksFail: false,
    workflows: [],
    saved: [],
  });
});

afterEach(() => {
  unmount();
  vi.useRealTimers();
});

const open = async (path: string, text: string) => {
  const { i18n } = await import('~/i18n');
  const { AgentPage } = await import('../agents/AgentPage');

  await i18n.loadNamespaces('assistant');

  return mount(
    path,
    text,
    createElement(
      Fragment,
      null,
      createElement(Link, { id: 'first', to: `${PAGE}?tab=setup` }),
      createElement(Link, { id: 'twin', to: `${TWIN_PAGE}?tab=setup` }),
      createElement(
        Routes,
        null,
        createElement(Route, { path: '/ai-team/:id', element: createElement(AgentPage) }),
      ),
    ),
  );
};

const pickOption = async (label: string) => {
  const option = await vi.waitFor(() => {
    const found = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((item) =>
      item.textContent?.includes(label),
    );

    expect(found).toBeDefined();

    return found;
  });

  await act(async () => {
    option?.click();
  });
};

const modelTrigger = () =>
  document.querySelector<HTMLButtonElement>('button[aria-label^="Model:"]');

const openModelPicker = () =>
  act(async () => {
    modelTrigger()?.click();
  });

const follow = async (id: 'first' | 'twin') => {
  await act(async () => document.getElementById(id)?.click());
  await vi.waitFor(() => expect(document.querySelector('textarea')).not.toBeNull());
};

describe("an AI employee's page", () => {
  it('leaves a brief being typed behind on the way to an employee with the same one', async () => {
    const page = await open(`${TWIN_PAGE}?tab=setup`, 'Brief it');

    await follow('first');
    await fill(page.querySelector('textarea'), 'Checks new leads.');
    expect(button('Save')?.disabled).toBe(false);
    await follow('twin');

    expect(page.querySelector('textarea')?.value).toBe(TWIN.instructions);
    expect(button('Save')?.disabled).toBe(true);
  });

  it('shows the saved token limit again when what was typed changes nothing', async () => {
    const page = await open(`${PAGE}?tab=about`, 'Monthly tokens');
    const limit = page.querySelector<HTMLInputElement>('input[aria-label="Monthly tokens"]');

    await fill(limit, '0');
    await act(async () => {
      limit?.focus();
      limit?.blur();
    });

    expect(limit?.value).toBe('');
    expect(server.saved).toEqual([]);
  });

  it('says why it cannot tell what the employee does now, instead of calling it ready', async () => {
    server.worksFail = true;

    const page = await open(`${PAGE}?tab=about`, 'Works are down');

    expect(page.textContent).not.toContain('Ready');
  });

  it('reads its workflows again once the next run is due', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const nextRunAt = new Date(Date.now() + 20_000).toISOString();
    const stats = { running: 1, succeeded: 4, failed: 1 };

    server.workflows = [automationOf({ nextRunAt })];

    const page = await open(`${PAGE}?tab=about`, 'Scheduled');

    server.workflows = [automationOf({ nextRunAt: null, stats })];
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(page.textContent).toContain('Scheduled');

    await act(() => vi.advanceTimersByTimeAsync(15_000));
    await vi.waitFor(() => expect(page.textContent).toContain('Working'));
  });
});

describe("choosing an AI employee's model", () => {
  it('saves a pick from any connected provider at once, even while the plan is still loading', async () => {
    server.planPending = true;

    await open(`${PAGE}?tab=about`, 'Runs on OpenAI · GPT-5');
    await openModelPicker();
    await pickOption('Claude Sonnet 4');

    await vi.waitFor(() =>
      expect(server.saved).toEqual([{ provider: 'anthropic', model: 'claude-sonnet-4' }]),
    );
    await vi.waitFor(() =>
      expect(modelTrigger()?.textContent).toContain('Anthropic · Claude Sonnet 4'),
    );
  });

  it('offers it on the Job tab too, and keeps a brief being typed when it saves', async () => {
    const page = await open(`${PAGE}?tab=setup`, 'Brief it');

    await fill(page.querySelector('textarea'), 'Checks new leads.');
    await openModelPicker();
    await pickOption('Claude Sonnet 4');
    await vi.waitFor(() => expect(server.saved).toHaveLength(1));
    await vi.waitFor(() => expect(button('Save')?.disabled).toBe(false));
    await press('Save');

    await vi.waitFor(() =>
      expect(server.saved[1]).toEqual({ name: EMPLOYEE.name, instructions: 'Checks new leads.' }),
    );
  });

  it('says why one provider lists no models, and still offers the other', async () => {
    server.models = [
      TWO_PROVIDERS[0],
      { provider: 'anthropic', label: 'Anthropic', error: 'Invalid API key', models: [] },
    ];

    const page = await open(`${PAGE}?tab=about`, 'Anthropic: Invalid API key');

    expect(page.textContent).toContain('Manage AI providers');
    await openModelPicker();
    await pickOption('GPT-5');
    await vi.waitFor(() => expect(server.saved).toEqual([{ provider: 'openai', model: 'gpt-5' }]));
  });

  it('names the providers connected only for the member, which it cannot run on', async () => {
    server.models = [];
    server.agent = { ...EMPLOYEE, runsOn: null };

    const page = await open(`${PAGE}?tab=about`, 'Connected only for you: OpenAI, Anthropic.');

    expect(page.textContent).toContain('No AI provider is connected for the organization.');
  });

  it('shows who does not manage AI settings what it runs on, and why it is not theirs to change', async () => {
    member.manages = false;

    const page = await open(`${PAGE}?tab=about`, 'Runs on OpenAI · GPT-5');

    expect(page.textContent).toContain('Only members who can manage AI settings can change these.');
    expect(modelTrigger()).toBeNull();
    expect(page.querySelector('input, textarea, [role="switch"]')).toBeNull();
  });
});
