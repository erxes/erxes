// @vitest-environment happy-dom
import { Sidebar } from 'erxes-ui';
import { createElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { AT, automationOf, EMPLOYEE } from '~/modules/settings/__tests__/employee';
import { mount, setUpSettings, unmount } from '~/modules/settings/__tests__/settingsHarness';

const member = { manages: true };

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async () => ({}),
}));

vi.mock('~/modules/auth/session', () => ({
  useCan: () => (action: string) => action !== 'assistant.manage' || member.manages,
  useSession: () => ({
    user: { id: 'u1' },
    organization: { country: 'MN', currency: 'MNT' },
    permissions: [],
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
  '/core/v1/assistant/works/given': () => ({ data: server.works }),
  '/core/v1/automations': () => ({
    data: [routine('r1', 'active'), routine('r2', 'active'), routine('r3', 'draft')],
  }),
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', async (request: Request) =>
    Response.json(ANSWERS[new URL(request.url).pathname]?.() ?? { data: [] }),
  );
}, 30_000);

beforeEach(() => {
  member.manages = true;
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
    expect(page.querySelector('a[href="/assistant"]')?.textContent).toBe(
      'AssistantMaster · Private',
    );
  });

  it('counts the same works in the rail as under "Needs you"', async () => {
    const { HomeRail } = await import('../components/HomeRail');
    const { HomeAiWork } = await import('../components/HomeAiWork');

    server.works = [...WORKS, workOf('user-12', 'blocked')];

    const page = await mount('/', 'Needs you2', [
      createElement(Sidebar.Provider, { key: 'rail' }, createElement(HomeRail)),
      createElement(HomeAiWork, { key: 'work' }),
    ]);

    const today = page.querySelector('a[href="/"]')?.closest('li');

    expect(today?.textContent).toBe('Today2');
  });

  it('puts the team above its work, each face leading to its chat', async () => {
    const { HomeAiWork } = await import('../components/HomeAiWork');

    const page = await mount('/', '2 routines', createElement(HomeAiWork));
    const strip = page.querySelector('[aria-label="AI team"]');

    expect([...(strip?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href'))).toEqual([
      '/ai-team/agent-of-user-9',
      '/ai-team/agent-of-user-10',
      '/ai-team/agent-of-user-11',
      '/ai-team/agent-of-user-12',
      '/ai-team/new',
    ]);
    // Nothing given yet: no empty lists under the team.
    expect(page.textContent).not.toContain('Latest work');
  });

  it('invites a manager to hire the first one, and only tells the others there is none', async () => {
    const { HomeAiWork } = await import('../components/HomeAiWork');

    server.team = [];

    const page = await mount('/', 'Build your AI team', createElement(HomeAiWork));

    expect(page.querySelector('a[href="/ai-team/new"]')?.textContent).toBe('Hire an AI employee');
    unmount();

    member.manages = false;

    const other = await mount('/', 'No AI employees yet', createElement(HomeAiWork));

    expect(other.querySelector('a')).toBeNull();
  });
});
