// @vitest-environment happy-dom
import { createElement } from 'react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { AT, button, EMPLOYEE, press } from './employee';
import { mount, setUpSettings, unmount } from './settingsHarness';

/** Whether the signed-in member manages AI employees; everyone here may chat. */
const member = { manages: false };

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async () => ({}),
}));

vi.mock('~/modules/auth/session', () => ({
  useCan: () => (action: string) => action !== 'assistant.manage' || member.manages,
  useSession: () => ({
    organization: { country: 'MN', currency: 'MNT' },
    user: { fullName: 'Saraa Bold' },
    permissions: [],
  }),
}));

const threadOf = (id: string, actsAs: string | null, updatedAt = AT) => ({
  id,
  title: 'Unpaid invoices',
  actsAs,
  plugin: null,
  agentKey: null,
  instance: null,
  pinned: false,
  createdAt: AT,
  updatedAt,
});

const server = {
  agent: EMPLOYEE as Record<string, unknown>,
  sent: [] as unknown[],
  lists: [] as URLSearchParams[],
  saved: [] as unknown[],
};

/** A conversation where the member asked and the employee answered. */
const WATCHED = {
  value: {
    conversation: { id: 0 },
    entries: [
      { id: 1, conversationId: 0, kind: 'assistant.user', data: [{ type: 'text', text: 'Go' }] },
      {
        id: 2,
        conversationId: 0,
        kind: 'pi.assistant',
        model: [{ role: 'assistant', content: [{ type: 'text', text: 'Three are unpaid' }] }],
      },
    ],
    docs: {},
  },
};

const ANSWERS: Record<string, () => unknown> = {
  '/core/v1/agents/agent-1': () => server.agent,
  '/core/v1/plugins': () => ({ data: [] }),
  '/core/v1/permissions': () => ({ data: [] }),
  '/core/v1/assistant/providers': () => ({ data: [{ provider: 'openai' }] }),
  '/core/v1/assistant/settings': () => ({
    codeMode: false,
    defaultProvider: null,
    defaultModel: null,
  }),
  '/core/v1/assistant/models': () => ({
    data: [
      {
        provider: 'openai',
        error: null,
        models: [{ id: 'gpt-a', family: 'gpt', name: 'GPT A', recommended: true, thinking: null }],
      },
    ],
  }),
  '/core/v1/assistant/threads/t1': () => threadOf('t1', 'user-9'),
  '/core/v1/assistant/threads/mine': () => threadOf('mine', null),
};

const answer = async (request: Request) => {
  const { pathname, searchParams } = new URL(request.url);

  if (pathname === '/core/v1/assistant/send') {
    server.sent.push(await request.json());

    return Response.json({ threadId: 't1' });
  }

  if (pathname === '/core/v1/assistant/threads') {
    server.lists.push(searchParams);

    return Response.json({
      data: [
        threadOf('t1', 'user-9', new Date().toISOString()),
        threadOf('t0', 'user-9', '2025-12-19T12:00:00.000Z'),
      ],
      pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
    });
  }

  if (pathname === '/core/v1/assistant/threads/t1/watch') {
    return new Response(`event: message\ndata: ${JSON.stringify(WATCHED)}\n\n`, {
      headers: { 'content-type': 'text/event-stream' },
    });
  }

  if (request.method === 'PATCH') {
    const change = z.record(z.string(), z.unknown()).parse(await request.json());

    server.saved.push(change);
    server.agent = { ...server.agent, ...change };
  }

  const reply = ANSWERS[pathname];

  return reply
    ? Response.json(reply())
    : Response.json({ code: 'NOT_FOUND', message: 'Not found' }, { status: 404 });
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', answer);
  await import('../agents/AgentPage');
}, 30_000);

beforeEach(() => {
  member.manages = false;
  Object.assign(server, { agent: EMPLOYEE, sent: [], lists: [], saved: [] });
});

afterEach(unmount);

const open = async (path: string, text: string) => {
  const { i18n } = await import('~/i18n');
  const { AgentPage } = await import('../agents/AgentPage');

  await i18n.loadNamespaces('assistant');

  return mount(
    path,
    text,
    createElement(
      Routes,
      null,
      createElement(Route, { path: '/ai-team/:id', element: createElement(AgentPage) }),
      createElement(Route, {
        path: '/assistant',
        element: createElement('p', null, 'The assistant page'),
      }),
    ),
  );
};

describe("an AI employee's chat", () => {
  it('greets a member who manages nothing, with its job and no way to restyle it', async () => {
    const page = await open('/ai-team/agent-1', 'Run your job now');

    expect(page.querySelector('h1')?.textContent).toBe('Desk');
    expect(page.textContent).toContain('Checks unpaid invoices each morning.');
    expect(page.querySelector('textarea')?.placeholder).toBe('Message Desk');
    expect(page.querySelector('[aria-label^="Model:"]')).toBeNull();
    expect(button('Change its look')).toBeUndefined();
    expect(button('Settings')).toBeUndefined();
  });

  it('attaches files but selects no part of a page, as none shows beside it', async () => {
    await open('/ai-team/agent-1', 'Run your job now');

    expect(button('Attach files')).toBeDefined();
    expect(button('Select part of the page')).toBeUndefined();
  });

  it('sends a starter to the employee, then follows its thread in place', async () => {
    const page = await open('/ai-team/agent-1', 'Run your job now');

    await press('Run your job now');

    await vi.waitFor(() => expect(page.textContent).toContain('Three are unpaid'));
    expect(server.sent).toEqual([
      {
        actsAs: 'user-9',
        message: {
          parts: [{ type: 'text', text: 'Do your job once now and show me the result.' }],
        },
      },
    ]);
    expect(window.location.search).toBe('?thread=t1');

    await press('New chat');
    await vi.waitFor(() => expect(page.textContent).toContain('Run your job now'));
    await vi.waitFor(() => expect(window.location.search).toBe(''));
  });

  it('lists only the chats with this employee, each opening on its page', async () => {
    await open('/ai-team/agent-1', 'Run your job now');
    await press('Chats');

    await vi.waitFor(() =>
      expect(document.querySelector('a[href="/ai-team/agent-1?thread=t1"]')).not.toBeNull(),
    );
    expect(server.lists.map((query) => query.get('actsAs'))).toEqual(['user-9']);

    // Chats of one name are told apart by when they were: the time, after the day unless today.
    const times = [...document.querySelectorAll('[role="dialog"] time')];

    expect(times.map((time) => time.textContent)).toEqual([
      expect.stringMatching(/^\d{1,2}:\d{2} [AP]M$/),
      expect.stringMatching(/^Dec 19, \d{1,2}:\d{2} [AP]M$/),
    ]);
  });

  it("leaves a chat that is not this employee's to the assistant's page", async () => {
    await open('/ai-team/agent-1?thread=mine', 'The assistant page');

    expect(`${window.location.pathname}${window.location.search}`).toBe('/assistant?thread=mine');
  });

  it('asks for an AI provider when the employee has none to run on', async () => {
    server.agent = { ...EMPLOYEE, runsOn: null };

    const page = await open('/ai-team/agent-1', 'Ask an admin to connect an AI provider');

    expect(page.querySelector('textarea')?.disabled).toBe(true);
    expect(page.textContent).not.toContain('Run your job now');
  });

  it('lets a manager restyle it, saving each pick', async () => {
    member.manages = true;

    await open('/ai-team/agent-1', 'Run your job now');
    await press('Change its look');
    await vi.waitFor(() => expect(button('Violet')).toBeDefined());
    await press('Violet');
    await vi.waitFor(() => expect(server.saved).toHaveLength(1));
    // The next pick builds on the look the page shows.
    await vi.waitFor(() => expect(button('Violet')?.getAttribute('aria-pressed')).toBe('true'));
    await press('Cloud');
    await vi.waitFor(() => expect(server.saved).toHaveLength(2));

    expect(server.saved[1]).toEqual({
      avatarBody: 'cloud',
      avatarColor: 'violet',
      avatarExpression: 'attentive',
    });
  });
});
