// @vitest-environment happy-dom
import type { AssistantSubagent } from '@erxes/core-contract/assistantEntries';
import { Sidebar } from 'erxes-ui';
import { act, createElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { AT, EMPLOYEE } from '~/modules/settings/__tests__/employee';
import { mount, setUpSettings, unmount } from '~/modules/settings/__tests__/settingsHarness';

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async () => ({}),
}));

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({
    user: { id: 'u1', fullName: 'Bat' },
    organization: { country: 'MN', currency: 'MNT' },
    permissions: ['assistant.chat'],
  }),
}));

const TEAM = [
  { id: 'user-9', kind: 'agent', email: null, fullName: 'Desk', avatarUrl: null },
  { id: 'user-10', kind: 'agent', email: null, fullName: 'Sales', avatarUrl: null },
];

const AGENTS = [
  { ...EMPLOYEE, id: 'agent-9', userId: 'user-9' },
  { ...EMPLOYEE, id: 'agent-10', userId: 'user-10', name: 'Sales' },
];

const subagent = (
  conversationId: number,
  title: string,
  actsAs: string | null,
): AssistantSubagent => ({
  id: `sub-${conversationId}`,
  threadId: `chat-${actsAs ?? 'mine'}`,
  actsAs,
  conversationId,
  title,
  status: 'working',
  createdAt: AT,
  updatedAt: AT,
});

const server = { subagents: [] as AssistantSubagent[], asked: [] as string[] };

const ANSWERS: Record<string, () => unknown> = {
  '/core/v1/users': () => ({ data: TEAM }),
  '/core/v1/agents': () => ({ data: AGENTS }),
  '/core/v1/assistant/appearance': () => ({ body: 'circle', color: 'ink', expression: 'neutral' }),
  '/core/v1/assistant/providers': () => ({ data: [{ provider: 'openai', label: 'OpenAI' }] }),
  '/core/v1/assistant/subagents': () => ({ data: server.subagents }),
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', async (request: Request) => {
    const { pathname, search } = new URL(request.url);

    if (pathname.endsWith('/subagents')) server.asked.push(search);

    return Response.json(ANSWERS[pathname]?.() ?? { data: [] });
  });
}, 30_000);

beforeEach(() => {
  Object.assign(server, { subagents: [], asked: [] });
});

afterEach(unmount);

const rail = async (path: string, text: string) => {
  const { HomeRail } = await import('../components/HomeRail');

  return mount(path, text, createElement(Sidebar.Provider, null, createElement(HomeRail)));
};

const trigger = (page: ParentNode, text: string) =>
  [...page.querySelectorAll('button')].find((one) => one.textContent === text);

const sessions = (page: ParentNode) =>
  [...page.querySelectorAll('a[href*="sub="]')].map((link) => [
    link.textContent,
    link.getAttribute('href'),
  ]);

describe('the sub-agents at work in the rail', () => {
  it('counts them under the agent that started them, and opens to their live sessions', async () => {
    server.subagents = [
      subagent(21, 'Score the leads', 'user-9'),
      subagent(22, 'Read the orders', 'user-9'),
      subagent(31, 'Find the invoice', null),
    ];

    const page = await rail('/', '2 sub-agents working…');
    const desk = trigger(page, '2 sub-agents working…');

    expect(server.asked[0]).toBe('?status=working');
    expect(desk?.closest('li')?.textContent).toContain('Desk');
    expect(desk?.getAttribute('aria-expanded')).toBe('false');
    expect(sessions(page)).toEqual([]);

    await act(async () => desk?.click());
    expect(sessions(page)).toEqual([
      ['Score the leads', '/ai-team/agent-9?thread=chat-user-9&sub=21'],
      ['Read the orders', '/ai-team/agent-9?thread=chat-user-9&sub=22'],
    ]);

    const mine = trigger(page, '1 sub-agent working…');

    expect(mine?.closest('li')?.textContent).toContain('Assistant');
    await act(async () => mine?.click());
    expect(sessions(page)).toContainEqual([
      'Find the invoice',
      '/assistant?thread=chat-mine&sub=31',
    ]);
  });

  it('marks the session that is open', async () => {
    server.subagents = [subagent(21, 'Score the leads', 'user-9')];

    const page = await rail('/ai-team/agent-9?thread=chat-user-9&sub=21', '1 sub-agent working…');

    await act(async () => trigger(page, '1 sub-agent working…')?.click());
    expect(page.querySelector('a[href*="sub="]')?.getAttribute('data-active')).toBe('true');
  });

  it('goes away once they have all ended', async () => {
    server.subagents = [subagent(21, 'Score the leads', 'user-9')];

    const page = await rail('/', '1 sub-agent working…');

    server.subagents = [];
    // Back on the tab, the rail asks again.
    await act(async () => window.dispatchEvent(new Event('visibilitychange')));
    await vi.waitFor(() => expect(page.textContent).not.toContain('working…'));
    expect(page.textContent).toContain('Desk');
  });
});
