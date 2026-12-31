// @vitest-environment happy-dom
import { act, createElement, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { directReplies, EMPLOYEE, press } from './employee';
import {
  modelTrigger,
  openModelPicker,
  pickOption,
  providerReplies,
  TWO_PROVIDERS,
} from './modelPicker';
import { mount, setUpSettings, unmount } from './settingsHarness';

const member = { manages: true };

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async () => ({}),
}));

vi.mock('~/modules/auth/session', () => ({
  useCan: () => (action: string) => action !== 'assistant.manage' || member.manages,
  useSession: () => ({
    organization: { country: 'MN', currency: 'MNT' },
    user: { id: 'user-1', fullName: 'Saraa Bold' },
    permissions: [],
  }),
}));

const GPT = { provider: 'openai', model: 'gpt-5' };

const SONNET = { provider: 'anthropic', model: 'claude-sonnet-4' };

const ERXES = { provider: 'erxes', model: 'erxes' };

const ONE_MODEL = {
  provider: 'erxes',
  label: 'erxes AI',
  error: null,
  models: [{ id: 'erxes', family: '', name: 'erxes AI', recommended: true, thinking: null }],
};

/** The organisation's default is GPT-5. */
const START = {
  agent: { ...EMPLOYEE, runsOn: GPT } as Record<string, unknown>,
  models: TWO_PROVIDERS as unknown[],
  plan: { saas: false, aiLocked: false },
  refuses: false,
  /** The path that answers with an error. */
  fails: '',
};

const server = { ...START, saved: [] as unknown[], answered: new Set<string>() };

const ANSWERS: Record<string, () => unknown> = {
  ...directReplies,
  ...providerReplies,
  [`/core/v1/agents/${EMPLOYEE.id}`]: () => server.agent,
  '/core/v1/agents': () => ({ data: [server.agent] }),
  '/core/v1/plugins': () => ({ data: [] }),
  '/core/v1/roles': () => ({ data: [] }),
  '/core/v1/assistant/models': () => ({ data: server.models }),
  '/core/v1/plan': () => server.plan,
};

const Pick = z.object({ provider: z.string().nullable(), model: z.string().nullable() });

const answer = async (request: Request) => {
  const { pathname } = new URL(request.url);

  if (request.method === 'PATCH') {
    const pick = Pick.parse(await request.json());

    server.saved.push(pick);

    if (server.refuses) {
      return Response.json(
        { defined: true, code: 'LIMIT_EXCEEDED', status: 400, message: 'Not now', data: {} },
        { status: 400 },
      );
    }

    server.agent = { ...server.agent, ...pick, runsOn: pick.provider ? pick : GPT };
  }

  const reply = pathname === server.fails ? undefined : ANSWERS[pathname];

  server.answered.add(pathname);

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
    import('../agents/EmployeeDirect'),
    import('../agents/EmployeeModelPicker'),
    import('../agents/EmployeeProfile'),
    import('../agents/TryAgent'),
  ]);
}, 30_000);

beforeEach(() => {
  member.manages = true;
  Object.assign(server, START, { saved: [], answered: new Set() });
});

afterEach(unmount);

const openChat = async (text = EMPLOYEE.instructions) => {
  const { i18n } = await import('~/i18n');
  const { AgentPage } = await import('../agents/AgentPage');

  await i18n.loadNamespaces('assistant');

  const page = await mount(
    `/ai-team/${EMPLOYEE.id}`,
    text,
    createElement(
      Routes,
      null,
      createElement(Route, { path: '/ai-team/:id', element: createElement(AgentPage) }),
    ),
  );

  await vi.waitFor(() => expect(page.querySelector('textarea')).not.toBeNull());

  return page;
};

const shownModel = () => modelTrigger()?.textContent;

const pinned = (runsOn: typeof GPT) => ({ ...EMPLOYEE, ...runsOn, runsOn });

describe("an AI employee's model in its message box", () => {
  it('changes without leaving the chat, and Settings shows the same', async () => {
    const page = await openChat();

    await vi.waitFor(() => expect(shownModel()).toBe('OpenAI · GPT-5'));
    await openModelPicker();
    await pickOption('Claude Sonnet 4');
    await vi.waitFor(() => expect(server.saved).toEqual([SONNET]));
    await vi.waitFor(() => expect(shownModel()).toBe('Anthropic · Claude Sonnet 4'));

    await press('Settings');
    await vi.waitFor(() => expect(page.textContent).toContain('It always uses this model.'));
    expect(shownModel()).toBe('Anthropic · Claude Sonnet 4');
  });

  it("goes back to the organization's default, and names the model that is", async () => {
    server.agent = pinned(SONNET);

    await openChat();
    await vi.waitFor(() => expect(shownModel()).toBe('Anthropic · Claude Sonnet 4'));
    await openModelPicker();
    await pickOption("The organization's default");

    await vi.waitFor(() => expect(server.saved).toEqual([{ provider: null, model: null }]));
    await vi.waitFor(() => expect(shownModel()).toBe('OpenAI · GPT-5'));
  });

  it('names a model its provider no longer lists, and offers the others', async () => {
    server.agent = pinned({ provider: 'openai', model: 'gpt-gone' });

    await openChat();
    await vi.waitFor(() => expect(shownModel()).toContain('gpt-gone'));
    await openModelPicker();
    await pickOption('GPT-5');
    await vi.waitFor(() => expect(server.saved).toEqual([GPT]));
  });

  it('shows the model it still runs on when a change is refused', async () => {
    server.refuses = true;

    await openChat();
    await vi.waitFor(() => expect(shownModel()).toBe('OpenAI · GPT-5'));
    await openModelPicker();
    await pickOption('Claude Sonnet 4');

    await vi.waitFor(() => expect(server.saved).toHaveLength(1));
    await vi.waitFor(() => expect(modelTrigger()?.disabled).toBe(false));
    expect(shownModel()).toBe('OpenAI · GPT-5');
  });

  it("is in a customer agent's test chat too", async () => {
    server.agent = { ...EMPLOYEE, runsOn: GPT, inTeam: false, userId: null };

    await openChat('It answers as a visitor would see it');
    await vi.waitFor(() => expect(shownModel()).toBe('OpenAI · GPT-5'));
  });

  it('names the model it runs on when that is not the one picked', async () => {
    server.agent = { ...pinned(GPT), runsOn: SONNET };

    await openChat();
    await vi.waitFor(() => expect(shownModel()).toBe('Anthropic · Claude Sonnet 4'));
  });

  it.each(['models', 'providers'])('says why the %s did not load', async (list) => {
    server.fails = `/core/v1/assistant/${list}`;

    await openChat();
    await vi.waitFor(() => expect(modelTrigger()).not.toBeNull());
    await openModelPicker();
    await vi.waitFor(() =>
      expect(document.querySelector('[role="listbox"]')?.textContent).toContain('Not Found'),
    );
  });

  it('says why the employee did not load, with a retry', async () => {
    const { EmployeeModel } = await import('../agents/EmployeeModel');

    server.fails = `/core/v1/agents/${EMPLOYEE.id}`;
    await mount('/', 'Not Found', createElement(EmployeeModel, { userId: EMPLOYEE.userId }));

    server.fails = '';
    await press('Try again');
    await vi.waitFor(() => expect(shownModel()).toBe('OpenAI · GPT-5'));
  });

  it('closes its menu when an answer starts, and keeps it closed after', async () => {
    const { EmployeeModelPicker } = await import('../agents/EmployeeModelPicker');
    const answering = { set: (_busy: boolean) => undefined as void };

    const Chat = () => {
      const [busy, setBusy] = useState(false);

      answering.set = setBusy;

      return createElement(EmployeeModelPicker, { agentId: EMPLOYEE.id, disabled: busy });
    };

    await mount('/', 'GPT-5', createElement(Chat));
    await openModelPicker();
    await vi.waitFor(() => expect(document.querySelector('[role="option"]')).not.toBeNull());

    await act(async () => answering.set(true));
    await vi.waitFor(() => expect(document.querySelector('[role="option"]')).toBeNull());

    await act(async () => answering.set(false));
    expect(modelTrigger()?.disabled).toBe(false);
    expect(document.querySelector('[role="option"]')).toBeNull();
  });

  it('is left out for a member who does not manage AI employees', async () => {
    member.manages = false;

    await openChat();
    expect(modelTrigger()).toBeNull();
  });

  it.each([
    ['the plan picks the model', { plan: { saas: true, aiLocked: true } }],
    [
      'erxes AI has one model',
      {
        plan: { saas: true, aiLocked: false },
        models: [ONE_MODEL],
        agent: { ...EMPLOYEE, runsOn: ERXES },
      },
    ],
    [
      'a self-hosted organization has one model',
      { models: [ONE_MODEL], agent: { ...EMPLOYEE, runsOn: ERXES } },
    ],
    ['no AI provider is connected', { models: [], agent: { ...EMPLOYEE, runsOn: null } }],
  ])('is left out when %s', async (_why, given) => {
    Object.assign(server, given);

    await openChat();
    await vi.waitFor(() => {
      expect([...server.answered]).toEqual(
        expect.arrayContaining(['/core/v1/plan', '/core/v1/assistant/models']),
      );
      expect(modelTrigger()).toBeNull();
    });
  });
});
