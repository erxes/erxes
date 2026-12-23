// @vitest-environment happy-dom
import { createElement } from 'react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { tabsOf } from '~/modules/assistant/__tests__/sidepanelHarness';
import { automationOf, button, EMPLOYEE, fill, press } from './employee';
import { mount, setUpSettings, unmount } from './settingsHarness';

/** The actions the signed-in member may not do. */
const member = { denied: [] as string[] };

const ROLE_LIMITS = 'Both the requester’s role and the employee’s role must allow the task.';

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async () => ({}),
}));

vi.mock('~/modules/auth/session', () => ({
  useCan: () => (action: string) => !member.denied.includes(action),
  useSession: () => ({
    organization: { country: 'MN', currency: 'MNT', timezone: 'Asia/Ulaanbaatar' },
    user: { fullName: 'Saraa Bold' },
    permissions: [],
  }),
}));

type Row = ReturnType<typeof automationOf>;

const server = {
  automations: [] as Row[],
  /** Every change sent, as "METHOD path" with its body. */
  sent: [] as [string, unknown][],
  /** What core finds wrong when a workflow is turned on. */
  problems: [] as string[],
};

const ANSWERS: Record<string, () => unknown> = {
  [`/core/v1/agents/${EMPLOYEE.id}`]: () => EMPLOYEE,
  '/core/v1/agents': () => ({ data: [EMPLOYEE] }),
  '/core/v1/plugins': () => ({ data: [] }),
  [`/core/v1/users/${EMPLOYEE.userId}`]: () => ({
    id: EMPLOYEE.userId,
    kind: 'agent',
    role: 'sales',
  }),
  '/core/v1/roles': () => ({
    data: [{ key: 'sales', name: 'Sales', permissions: [], grantablePermissions: [] }],
  }),
  '/core/v1/permissions': () => ({ data: [] }),
  '/core/v1/assistant/models': () => ({ data: [] }),
  '/core/v1/assistant/works/given': () => ({ data: [] }),
  '/core/v1/automations': () => ({ data: server.automations }),
  '/core/v1/automations/catalog': () => ({
    triggers: [{ type: 'core.customer.created', label: 'Customer created', plugin: null }],
    actions: [],
  }),
};

const change = (id: string, over: Record<string, unknown>) => {
  server.automations = server.automations.map((row) => (row.id === id ? { ...row, ...over } : row));

  return Response.json(server.automations.find((row) => row.id === id));
};

/** Core's automations, kept in memory: create, change, turn on and off, start and delete. */
const write = async (request: Request, pathname: string) => {
  const text = await request.text();
  const body = z.record(z.string(), z.unknown()).parse(text ? JSON.parse(text) : {});
  const [id = '', action] = pathname.replace('/core/v1/automations', '').split('/').slice(1);

  server.sent.push([`${request.method} ${pathname.replace('/core/v1', '')}`, body]);

  if (request.method === 'DELETE') {
    server.automations = server.automations.filter((row) => row.id !== id);

    return Response.json({ id });
  }

  if (!id) {
    const made = automationOf({ ...body, id: 'made-1', status: 'draft', nextRunAt: null });

    server.automations = [made, ...server.automations];

    return Response.json(made);
  }

  if (action === 'activate' && server.problems.length > 0)
    return Response.json(
      {
        defined: true,
        code: 'INVALID_AUTOMATION',
        status: 400,
        message: 'The automation is not ready',
        data: { problems: server.problems },
      },
      { status: 400 },
    );

  if (action === 'activate') return change(id, { status: 'active' });

  if (action === 'pause') return change(id, { status: 'paused' });

  if (action === 'start') return Response.json({ started: 1, skipped: 0, continuing: false });

  return change(id, body);
};

const answer = async (request: Request) => {
  const { pathname } = new URL(request.url);

  if (request.method !== 'GET') return write(request, pathname);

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
  member.denied = [];
  Object.assign(server, { automations: [], sent: [], problems: [] });
});

afterEach(unmount);

const PAGE = `/ai-team/${EMPLOYEE.id}`;

const open = async (path: string, text: string) => {
  const { i18n } = await import('~/i18n');
  const { AgentPage } = await import('../agents/AgentPage');
  const { Toaster } = await import('erxes-ui');

  await i18n.loadNamespaces('assistant');

  return mount(path, text, [
    createElement(
      Routes,
      { key: 'page' },
      createElement(Route, { path: '/ai-team/:id', element: createElement(AgentPage) }),
    ),
    createElement(Toaster, { key: 'toasts' }),
  ]);
};

const field = (label: string) => {
  const id = [...document.querySelectorAll('label')].find(
    (each) => each.textContent === label,
  )?.htmlFor;

  return document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[id="${id}"]`);
};

/** The tabs in the page's header, and in the bar under it which a phone shows instead. */
const modes = () => {
  const [inHeader, onPhone, ...others] = [
    ...document.querySelectorAll('[role="tablist"][aria-label="Parts of this page"]'),
  ].map((bar) => [...bar.querySelectorAll('[role="tab"]')].map((each) => each.textContent));

  expect(onPhone).toEqual(inHeader);
  expect(others).toEqual([]);

  return inHeader;
};

describe("the parts of an AI employee's page", () => {
  it('gives a manager its profile, workflows and settings, with how many workflows are on', async () => {
    server.automations = [
      automationOf(),
      automationOf({ id: 'flow-2', status: 'paused' }),
      automationOf({ id: 'flow-3', kind: 'flow' }),
    ];
    await open(PAGE, EMPLOYEE.instructions);

    await vi.waitFor(() => expect(modes()).toEqual(['About', 'Workflows1', 'Settings']));

    await press('Settings');
    await vi.waitFor(() => expect(window.location.search).toBe('?tab=setup'));
    await vi.waitFor(() => expect(document.body.textContent).toContain('Brief it'));
  });

  it('shows who does not manage it its job and access, and no settings', async () => {
    member.denied = ['assistant.manage', 'automations.view', 'automations.manage'];

    const page = await open(`${PAGE}?tab=setup`, 'Sales');

    expect(page.textContent).toContain('Team role');
    expect(page.textContent).toContain(ROLE_LIMITS);
    expect(page.textContent).not.toContain('API key');
    expect(button('Chat')).toBeUndefined();
    expect(button('Settings')).toBeUndefined();
    expect(page.textContent).toContain(EMPLOYEE.instructions);
    expect(page.querySelector('input, textarea')).toBeNull();
  });

  it('keeps the profile available without disclosing a role to someone who cannot view the team', async () => {
    member.denied = ['team.view'];
    const page = await open(PAGE, EMPLOYEE.instructions);
    expect(page.textContent).toContain(ROLE_LIMITS);
    expect(page.textContent).not.toContain('API key');
    expect(page.textContent).not.toContain('Sales');
  });

  it('opens an old link to its files on the profile, with the files in the side panel', async () => {
    await open(`${PAGE}?tab=files`, EMPLOYEE.instructions);

    await vi.waitFor(() => expect(tabsOf()).toEqual(['[Files]']));
    expect(
      [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map(
        (tab) => tab.textContent,
      ),
    ).toEqual(['About', 'About']);
  });
});

describe("an AI employee's workflows", () => {
  it('says when each runs, what it does and how it went, and leaves out the rest', async () => {
    server.automations = [
      automationOf(),
      automationOf({
        id: 'other',
        name: "Someone else's",
        definition: {
          trigger: { kind: 'manual' },
          steps: [{ id: 'ai', type: 'ai', agentId: 'user-10', goal: '' }],
          reentry: 'always',
        },
      }),
      automationOf({ id: 'plain', name: 'A flow', kind: 'flow' }),
    ];

    const page = await open(`${PAGE}?tab=workflows`, 'Morning brief');

    expect(page.textContent).toContain('Active');
    expect(page.textContent).toContain("Uses employee's job brief");
    expect(page.textContent).toContain('4 done');
    expect(page.textContent).toContain('1 failed');
    expect(page.textContent).not.toContain("Someone else's");
    expect(page.textContent).not.toContain('A flow');
    expect(page.querySelector('a[href="/automations/flow-1"]')).not.toBeNull();
  });

  it("says the schedule and the next run on the organisation's clock", async () => {
    // 09:00 in Ulaanbaatar, which no other zone's clock shows at that instant but UTC+8's.
    server.automations = [automationOf({ nextRunAt: '2026-12-21T01:00:00.000Z' })];

    const page = await open(`${PAGE}?tab=workflows`, 'Morning brief');

    expect(page.textContent).toContain('Every day at 09:00 · Ulaanbaatar, UTC+8');
    expect(page.textContent).toContain('Next: Dec 21, 2026, 9:00 AM');
  });

  it('heads the quick starts of an employee with no workflows', async () => {
    const page = await open(`${PAGE}?tab=workflows`, 'Weekly Monday check');

    expect(page.querySelector('h2')?.textContent).toBe('Start with a routine');
    expect(button('New workflow')).toBeDefined();
  });

  it('makes and turns on a quick start in one click', async () => {
    const page = await open(`${PAGE}?tab=workflows`, 'Weekly Monday check');

    await press('Weekly Monday checkEvery Mon · 09:00');
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('Weekly Monday check is on'),
    );

    expect(server.sent).toEqual([
      [
        'POST /automations',
        {
          name: 'Weekly Monday check',
          definition: {
            trigger: { kind: 'schedule', every: 'week', at: '09:00', weekdays: [1] },
            steps: [{ id: 'ai', type: 'ai', agentId: 'user-9', goal: '' }],
            reentry: 'always',
          },
        },
      ],
      ['POST /automations/made-1/activate', expect.anything()],
    ]);
    await vi.waitFor(() => expect(page.textContent).toContain('Active'));
  });

  it('runs one now and turns it off', async () => {
    server.automations = [automationOf()];
    await open(`${PAGE}?tab=workflows`, 'Morning brief');

    await press('Run now');
    await vi.waitFor(() => expect(document.body.textContent).toContain('Morning brief is running'));

    const toggle = document.querySelector<HTMLElement>('[role="switch"]');

    expect(toggle?.getAttribute('aria-label')).toBe('Pause');
    toggle?.click();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Paused'));
    expect(server.sent.map(([what]) => what)).toEqual([
      'POST /automations/flow-1/start',
      'POST /automations/flow-1/pause',
    ]);
    // Core starts only a workflow that is on.
    expect(button('Run now')?.disabled).toBe(true);
  });

  it('keeps the sheet open on what core refused, and the next try changes the same workflow', async () => {
    server.problems = ['Choose who does it'];
    await open(`${PAGE}?tab=workflows`, 'Weekly Monday check');

    await press('New workflow');
    await vi.waitFor(() => expect(field('Task')).not.toBeNull());
    await fill(field('Task'), 'List overdue invoices');
    await press('Save & turn on');
    await vi.waitFor(() =>
      expect(document.querySelector('[role="alert"]')?.textContent).toBe('Choose who does it'),
    );

    server.problems = [];
    await press('Save & turn on');
    await vi.waitFor(() => expect(document.body.textContent).toContain('Desk · Daily is on'));

    expect(server.sent.map(([what]) => what)).toEqual([
      'POST /automations',
      'POST /automations/made-1/activate',
      'PATCH /automations/made-1',
      'POST /automations/made-1/activate',
    ]);
    expect(server.automations).toHaveLength(1);
    expect(server.automations[0]).toMatchObject({
      name: 'Desk · Daily',
      status: 'active',
      definition: { steps: [{ agentId: 'user-9', goal: 'List overdue invoices' }] },
    });
  });

  it('saves a draft without turning it on', async () => {
    await open(`${PAGE}?tab=workflows`, 'Weekly Monday check');
    await press('New workflow');
    await vi.waitFor(() => expect(field('Name')).not.toBeNull());
    await fill(field('Name'), 'Friday wrap-up');
    await press('Manual');
    await press('Save as draft');

    await vi.waitFor(() => expect(document.body.textContent).toContain('Draft'));
    expect(server.sent).toEqual([
      [
        'POST /automations',
        {
          name: 'Friday wrap-up',
          definition: {
            trigger: { kind: 'manual' },
            steps: [{ id: 'ai', type: 'ai', agentId: 'user-9', goal: '' }],
            reentry: 'always',
          },
        },
      ],
    ]);
  });

  it('offers no controls to a member who may only see workflows', async () => {
    member.denied = ['automations.manage'];
    server.automations = [automationOf()];

    const page = await open(`${PAGE}?tab=workflows`, 'Morning brief');

    expect(button('New workflow')).toBeUndefined();
    expect(button('Run now')).toBeUndefined();
    expect(page.querySelector('[role="switch"]')).toBeNull();
  });
});
