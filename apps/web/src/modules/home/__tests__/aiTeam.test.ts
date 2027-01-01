// @vitest-environment happy-dom
import { Sidebar } from 'erxes-ui';
import { act, createElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { AT, automationOf, EMPLOYEE } from '~/modules/settings/__tests__/employee';
import { mount, setUpSettings, unmount } from '~/modules/settings/__tests__/settingsHarness';

const member = { manages: true, chats: true, seesTeam: true };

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

    if (action === 'team.view') return member.seesTeam;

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

const workOf = (agentId: string, status: string, id = `work-${agentId}`) => ({
  id,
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

const server = { team: TEAM, works: [] as ReturnType<typeof workOf>[], refused: '' };

/** A page of `rows` as core sends it: `limit` of them after the cursor's. */
const pageOf = <Row extends { id: string }>(rows: Row[], asked: URLSearchParams) => {
  const cursor = asked.get('cursor');
  const from = cursor ? rows.findIndex((row) => row.id === cursor) + 1 : 0;
  const data = rows.slice(from, from + Number(asked.get('limit') ?? 30));

  return {
    data,
    pageInfo: {
      hasNextPage: from + data.length < rows.length,
      hasPreviousPage: from > 0,
      startCursor: data[0]?.id ?? null,
      endCursor: data.at(-1)?.id ?? null,
    },
  };
};

const ANSWERS: Record<string, (asked: URLSearchParams) => unknown> = {
  '/core/v1/users': (asked) => pageOf(server.team, asked),
  '/core/v1/agents': () => ({ data: server.team.length > 0 ? AGENTS : [] }),
  '/core/v1/assistant/appearance': () => ({ body: 'circle', color: 'ink', expression: 'neutral' }),
  '/core/v1/assistant/providers': () => ({ data: [{ provider: 'openai', label: 'OpenAI' }] }),
  '/core/v1/assistant/works/given': (asked) =>
    pageOf(
      server.works.filter((work) => asked.get('status')?.split(',').includes(work.status) ?? true),
      asked,
    ),
  '/core/v1/notifications': (asked) => pageOf([], asked),
  '/core/v1/automations': () => ({
    data: [routine('r1', 'active'), routine('r2', 'active'), routine('r3', 'draft')],
  }),
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('ResizeObserver', WideObserver);
  vi.stubGlobal('fetch', async (request: Request) => {
    const { pathname, searchParams } = new URL(request.url);

    return pathname === server.refused
      ? Response.json({ code: 'FORBIDDEN', message: 'Not allowed' }, { status: 403 })
      : Response.json(ANSWERS[pathname]?.(searchParams) ?? { data: [] });
  });
}, 30_000);

beforeEach(() => {
  Object.assign(member, { manages: true, chats: true, seesTeam: true });
  Object.assign(server, { team: TEAM, works: [], refused: '' });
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

  it('counts and lists what waits for the member however many works there are', async () => {
    const { HomeRail } = await import('../components/HomeRail');
    const { HomeNeedsYou } = await import('../components/HomeWorks');

    // Newer works that are done, then more questions than one page holds.
    server.works = [
      ...Array.from({ length: 40 }, (_, i) => workOf('user-12', 'done', `done-${i}`)),
      ...Array.from({ length: 101 }, (_, i) => workOf('user-9', 'needs_you', `asks-${i}`)),
    ];

    const page = await mount('/', 'Needs you101', [
      createElement(Sidebar.Provider, { key: 'rail' }, createElement(HomeRail)),
      createElement(HomeNeedsYou, { key: 'work' }),
    ]);

    expect(page.querySelector('a[href="/"]')?.closest('li')?.textContent).toBe('Today101');
    expect(page.textContent).toContain('AsksNeeds you');
  });

  it('lists the employees to a member who may chat but not see the team', async () => {
    const { HomeAiTeam } = await import('../components/HomeAiTeam');

    Object.assign(member, { manages: false, seesTeam: false });
    server.refused = '/core/v1/users';

    const page = await mount('/', 'Rests', createElement(HomeAiTeam));

    expect(page.querySelectorAll('li a')).toHaveLength(4);
  });

  it('lists every employee to a member who sees the team but may not chat', async () => {
    const { HomeAiTeam } = await import('../components/HomeAiTeam');

    Object.assign(member, { manages: false, chats: false });
    server.refused = '/core/v1/agents';
    server.team = Array.from({ length: 101 }, (_, i) => ({
      id: `user-${i}`,
      kind: 'agent',
      email: null,
      fullName: `Employee ${i}`,
      avatarUrl: null,
    }));

    const page = await mount('/', 'Employee 100', createElement(HomeAiTeam));

    expect(page.querySelectorAll('li a')).toHaveLength(101);
  });

  it('waits for no list the member may not read, and says when one fails', async () => {
    const { HomeAiTeam } = await import('../components/HomeAiTeam');

    Object.assign(member, { manages: false, chats: false, seesTeam: false });

    const none = await mount('/', 'No AI employees yet', createElement(HomeAiTeam));

    expect(none.querySelector('li a')).toBeNull();
    unmount();

    member.chats = true;
    server.refused = '/core/v1/agents';

    const failed = await mount('/', 'This could not be loaded.', createElement(HomeAiTeam));

    expect(failed.textContent).not.toContain('No AI employees yet');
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

const pressed = (page: Element) =>
  [...page.querySelectorAll('[aria-pressed="true"]')].map((face) =>
    face.getAttribute('aria-label'),
  );

const labelled = (page: Element, name: string) =>
  page.querySelector<HTMLButtonElement>(`[aria-label="${name}"]`);

describe('Home', () => {
  it('asks the assistant first, and lists what waits for the member under the box', async () => {
    const { HomePage } = await import('../HomePage');

    server.works = [...WORKS, workOf('user-12', 'done')];

    const page = await mount('/', 'Needs you', createElement(HomePage));

    expect(pressed(page)).toEqual(['Ask Assistant']);
    expect(page.querySelector('textarea')?.placeholder).toBe('Ask anything');

    const rowsUnder = (label: string) =>
      [...page.querySelectorAll(`section[aria-label="${label}"] li`)].map((row) => row.textContent);

    expect(rowsUnder('Needs you')).toEqual([expect.stringContaining('user-9')]);
    await vi.waitFor(() =>
      expect(rowsUnder('Finished')).toEqual([expect.stringContaining('user-12')]),
    );
  });

  it('asks the AI employee whose face is picked, and says the team sees the chat', async () => {
    const { HomePage } = await import('../HomePage');

    const page = await mount('/', 'Bat', createElement(HomePage));

    await vi.waitFor(() => expect(labelled(page, 'Ask Repeats')).not.toBeNull());
    expect(page.textContent).not.toContain('Your team sees this chat');
    act(() => labelled(page, 'Ask Repeats')?.click());

    expect(pressed(page)).toEqual(['Ask Repeats']);
    expect(page.querySelector('textarea')?.placeholder).toBe('Message Repeats');
    expect(page.textContent).toContain('Your team sees this chat');
  });

  it('has no box to ask, and no chat in its catalog, for a member who may not chat', async () => {
    const { HomePage } = await import('../HomePage');

    member.chats = false;

    const page = await mount('/', 'Bat', createElement(HomePage));

    expect(page.querySelector('textarea')).toBeNull();
    act(() => labelled(page, 'Customize')?.click());
    await vi.waitFor(() => expect(page.querySelector('aside')?.textContent).toContain('AI team'));
    expect(page.querySelector('aside')?.textContent).not.toContain('Assistant');
  });
});
