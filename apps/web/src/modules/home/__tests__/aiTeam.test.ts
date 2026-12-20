// @vitest-environment happy-dom
import { Sidebar } from 'erxes-ui';
import { act, createElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { AT, automationOf, EMPLOYEE } from '~/modules/settings/__tests__/employee';
import { mount, setUpSettings, unmount } from '~/modules/settings/__tests__/settingsHarness';

const member = { manages: true, chats: true };

/** The grid draws its tiles once it knows its width, which happy-dom never reports. */
class WideObserver {
  constructor(private readonly report: (entries: { contentRect: { width: number } }[]) => void) {}

  observe() {
    this.report([{ contentRect: { width: 1152 } }]);
  }

  disconnect() {
    return undefined;
  }
}

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async () => ({}),
}));

vi.mock('~/modules/auth/session', () => ({
  useCan: () => (action: string) => {
    if (action === 'assistant.manage') return member.manages;

    return action !== 'assistant.chat' || member.chats;
  },
  useSession: () => ({
    user: { id: 'u1', fullName: 'Bat' },
    organization: { country: 'MN', currency: 'MNT' },
    permissions: member.chats ? ['assistant.chat'] : [],
  }),
}));

/** Four employees: one waits for the member, one works, one has routines and one is free. */
const NAMES = { 'user-9': 'Asks', 'user-10': 'Works', 'user-11': 'Repeats', 'user-12': 'Rests' };

const TEAM = Object.entries(NAMES).map(([id, fullName]) => ({
  id,
  kind: 'agent',
  email: null,
  fullName,
  avatarUrl: null,
}));

const AGENTS = Object.entries(NAMES).map(([userId, name]) => ({
  ...EMPLOYEE,
  id: `agent-of-${userId}`,
  userId,
  name,
}));

const workOf = (agentId: string, status: string) => ({
  id: `work-${agentId}`,
  agentId,
  agentName: agentId,
  status,
  recordName: null,
  link: null,
  canAnswer: false,
  updatedAt: AT,
});

const routine = (id: string, status: string) =>
  automationOf({
    id,
    status,
    definition: {
      trigger: { kind: 'manual' },
      steps: [{ id: 'ai', type: 'ai', agentId: 'user-11', goal: '' }],
      reentry: 'always',
    },
  });

const server = { team: TEAM, works: [] as ReturnType<typeof workOf>[] };

const ANSWERS: Record<string, () => unknown> = {
  '/core/v1/users': () => ({ data: server.team }),
  '/core/v1/agents': () => ({ data: server.team.length > 0 ? AGENTS : [] }),
  '/core/v1/assistant/appearance': () => ({ body: 'circle', color: 'ink', expression: 'neutral' }),
  '/core/v1/assistant/providers': () => ({ data: [{ provider: 'openai', label: 'OpenAI' }] }),
  '/core/v1/assistant/works/given': () => ({ data: server.works }),
  '/core/v1/automations': () => ({
    data: [routine('r1', 'active'), routine('r2', 'active'), routine('r3', 'draft')],
  }),
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('ResizeObserver', WideObserver);
  vi.stubGlobal('fetch', async (request: Request) =>
    Response.json(ANSWERS[new URL(request.url).pathname]?.() ?? { data: [] }),
  );
}, 30_000);

beforeEach(() => {
  Object.assign(member, { manages: true, chats: true });
  Object.assign(server, { team: TEAM, works: [] });
});

afterEach(unmount);

const WORKS = [workOf('user-9', 'needs_you'), workOf('user-10', 'working')];

describe('the AI team on Home', () => {
  it('says in the rail what each employee does now, and marks the open one', async () => {
    const { HomeRail } = await import('../components/HomeRail');

    server.works = WORKS;

    const page = await mount(
      '/ai-team/agent-of-user-11?tab=workflows',
      '2 routines',
      createElement(Sidebar.Provider, null, createElement(HomeRail)),
    );

    const rows = [...page.querySelectorAll('a[href^="/ai-team/agent-of-"]')];

    await vi.waitFor(() =>
      expect(rows.map((row) => row.textContent)).toEqual([
        'AsksNeeds you',
        'WorksWorking',
        'Repeats2 routines',
        'RestsReady',
      ]),
    );
    expect(
      rows
        .filter((row) => row.getAttribute('data-active') === 'true')
        .map((row) => row.textContent),
    ).toEqual(['Repeats2 routines']);
    expect(page.querySelector('a[href="/assistant"]')?.textContent).toBe('Assistant');
  });

  it('counts the same works in the rail as under "Needs you"', async () => {
    const { HomeRail } = await import('../components/HomeRail');
    const { HomeNeedsYou } = await import('../components/HomeWorks');

    server.works = [...WORKS, workOf('user-12', 'blocked')];

    const page = await mount('/', 'Needs you2', [
      createElement(Sidebar.Provider, { key: 'rail' }, createElement(HomeRail)),
      createElement(HomeNeedsYou, { key: 'work' }),
    ]);

    const today = page.querySelector('a[href="/"]')?.closest('li');

    expect(today?.textContent).toBe('Today2');
  });

  it('lists the team in its tile, each face leading to its page', async () => {
    const { HomeAiTeam } = await import('../components/HomeAiTeam');

    const page = await mount('/', '2 routines', createElement(HomeAiTeam));

    expect([...page.querySelectorAll('li a')].map((a) => a.getAttribute('href'))).toEqual([
      '/ai-team/agent-of-user-9',
      '/ai-team/agent-of-user-10',
      '/ai-team/agent-of-user-11',
      '/ai-team/agent-of-user-12',
    ]);
    expect(page.querySelector('header a')?.getAttribute('href')).toBe('/ai-team/new');
  });

  it('keeps what waits for the member out of the latest work', async () => {
    const { HomeLatestWork } = await import('../components/HomeWorks');

    server.works = WORKS;

    const page = await mount('/', 'user-10', createElement(HomeLatestWork));

    expect(page.textContent).not.toContain('user-9');
  });

  it('says so when nothing waits for the member', async () => {
    const { HomeNeedsYou } = await import('../components/HomeWorks');

    const page = await mount('/', 'Nothing waits for you.', createElement(HomeNeedsYou));

    expect(page.querySelector('header')?.textContent).toBe('Needs you');
  });

  it('invites a manager to hire the first one, and only tells the others there is none', async () => {
    const { HomeAiTeam } = await import('../components/HomeAiTeam');

    server.team = [];

    const page = await mount('/', 'Build your AI team', createElement(HomeAiTeam));

    expect(page.querySelector('a[href="/ai-team/new"]')?.textContent).toBe('Hire an AI employee');
    unmount();

    member.manages = false;

    const other = await mount('/', 'No AI employees yet', createElement(HomeAiTeam));

    expect(other.querySelector('a')).toBeNull();
  });
});

const titles = (page: Element) => [...page.querySelectorAll('h2')].map((h) => h.textContent);

describe('Today', () => {
  it('opens with a chat with the assistant, the AI team and what needs the member', async () => {
    const { HomePage } = await import('../HomePage');

    const page = await mount('/', 'How can I help?', createElement(HomePage));

    expect(titles(page)).toEqual(['Assistant', 'AI team', 'Needs you']);
    expect(page.querySelector('textarea')).not.toBeNull();
    expect(page.textContent).toContain('Every Monday at 9:00, summarize new leads');
    // The chat is on the page it would pick from.
    expect(page.querySelector('[aria-label="Select part of the page"]')).toBeNull();
  });

  it('has no chat, on the page or in its catalog, for a member who may not chat', async () => {
    const { HomePage } = await import('../HomePage');

    member.chats = false;

    const page = await mount('/', 'Needs you', createElement(HomePage));

    expect(titles(page)).toEqual(['AI team', 'Needs you']);

    const customize = [...page.querySelectorAll('button')].find(
      (button) => button.textContent === 'Customize',
    );

    act(() => customize?.click());
    await vi.waitFor(() => expect(page.querySelector('aside')?.textContent).toContain('AI team'));
    expect(page.querySelector('aside')?.textContent).not.toContain('Assistant');
  });
});
