// @vitest-environment happy-dom
import type { TRecordExtensionProps, TRelationTabProps } from 'erxes-ui';
import { act, createElement } from 'react';
import { Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { mount, setUpSettings, unmount } from './settingsHarness';

const Icon = () => null;

const Payroll = ({ contentId }: TRecordExtensionProps) =>
  createElement('p', null, `Payroll settings of ${contentId}`);

const Activity = ({ contentId }: TRelationTabProps) =>
  createElement('p', null, `What payroll did as ${contentId}`);

const Booking = () => createElement('p', null, 'A booking section');

const Trips = () => createElement('p', null, 'Trips page');

const REMOTES: Record<string, unknown> = {
  'pms_ui/config': {
    CONFIG: {
      name: 'pms',
      path: 'pms',
      page: false,
      recordExtensions: [
        { name: 'payroll', hosts: ['core:agent'], title: 'Payroll', icon: Icon, Detail: Payroll },
      ],
      relationTabs: [
        {
          name: 'payroll',
          title: 'Payroll activity',
          icon: Icon,
          hosts: ['core:agent'],
          component: Activity,
        },
      ],
    },
  },
  'tms_ui/config': {
    CONFIG: {
      name: 'tms',
      path: 'tms',
      recordExtensions: [
        { name: 'booking', hosts: ['pms:room'], title: 'Bookings', icon: Icon, Detail: Booking },
      ],
      relationTabs: [{ name: 'trips', title: 'Trips', icon: Icon, component: Activity }],
    },
  },
  'tms_ui/tms': { default: Trips },
};

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async (id: string) => REMOTES[id] ?? {},
}));

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({
    organization: { country: 'MN', currency: 'MNT' },
    user: { onboardedAt: AT },
  }),
}));

vi.mock('~/modules/app/MainLayout', () => ({ MainLayout: () => createElement(Outlet) }));

const AT = '2026-11-20T08:00:00.000Z';

const AGENT = {
  id: 'agent-1',
  name: 'Desk',
  template: null,
  instructions: 'You are Desk.',
  provider: null,
  model: null,
  keyId: 'key-1',
  portalId: null,
  web: false,
  userId: 'user-9',
  createdBy: 'user-1',
  createdAt: AT,
  updatedAt: AT,
  inTeam: true,
  monthlyTokenLimit: null,
  avatarBody: 'squircle',
  avatarColor: 'blue',
  avatarExpression: 'attentive',
  usedThisMonth: 0,
  runsOn: null,
  plugins: [],
  // A legacy team employee can still have a key, which never controls team permissions.
  key: {
    id: 'key-1',
    userId: 'user-1',
    name: 'Desk',
    kind: 'regular',
    areas: { contacts: 'read' },
    pluginAccess: {},
    actions: {},
    integrations: [],
    mcpServers: [],
    ownRecords: false,
    unitIds: [],
    tagIds: [],
    allowedIps: [],
    redirectUris: [],
    updatedAt: AT,
  },
};

const answers: Record<string, unknown> = {
  [`/core/v1/agents/${AGENT.id}`]: AGENT,
  [`/core/v1/users/${AGENT.userId}`]: {
    id: AGENT.userId,
    kind: 'agent',
    role: 'member',
    status: 'active',
  },
  '/core/v1/roles': { data: [] },
  '/core/v1/plugins': { data: [] },
  '/core/v1/permissions': { data: [] },
  '/core/v1/saas/plan': { saas: false },
  '/core/v1/assistant/models': { data: [] },
  '/core/v1/portals': { data: [] },
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', async (request: Request) => {
    const { pathname } = new URL(request.url);

    if (!(pathname in answers)) throw new Error('offline');

    return Response.json(answers[pathname]);
  });
});

afterEach(unmount);

/** The gear opens settings from the employee profile. */
const SETTINGS = `/ai-team/${AGENT.id}?tab=setup`;

/** The agent's page at the address Home's rail opens it at. */
const agentRoutes = async () => {
  const { AgentPage } = await import('../agents/AgentPage');

  return createElement(
    Routes,
    { key: 'page' },
    createElement(Route, { path: '/ai-team/:id', element: createElement(AgentPage) }),
  );
};

/** The settings' own tabs, not those of the page's parts above them. */
const tabs = (container: Element) =>
  [
    ...container.querySelectorAll(
      '[role="tablist"]:not([aria-label="Parts of this page"]) [role="tab"]',
    ),
  ].map((tab) => tab.textContent);

describe("a made agent's page", () => {
  it("shows a plugin's Setup section and tab for the agent, and nothing of a plugin that declares none", async () => {
    const container = await mount(SETTINGS, `Payroll settings of ${AGENT.id}`, await agentRoutes());

    const cards = [...container.querySelectorAll('section')].filter(
      (card) => card.querySelector('h2')?.textContent,
    );

    const titles = cards.map((card) => card.querySelector('h2')?.textContent);
    const payroll = cards.find((card) => card.querySelector('h2')?.textContent === 'Payroll');

    const save = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Save',
    );

    expect(titles.slice(-2)).toEqual(['Brief it', 'Payroll']);
    expect(payroll?.textContent).toBe(`PayrollPayroll settings of ${AGENT.id}`);
    expect(payroll && save?.compareDocumentPosition(payroll)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(container.textContent).not.toContain('A booking section');
    expect(tabs(container)).toEqual([
      'About',
      'Job',
      'Memory',
      'Skills',
      'Payroll activity',
      'Activity',
    ]);

    const tab = [...container.querySelectorAll<HTMLElement>('[role="tab"]')].find(
      (trigger) => trigger.textContent === 'Payroll activity',
    );

    await act(async () => {
      tab?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
      tab?.click();
    });
    await vi.waitFor(() =>
      expect(container.textContent).toContain(`What payroll did as ${AGENT.id}`),
    );
  });
});

describe('a plugin without a page of its own', () => {
  it('gets no route, a Home tile to its settings, and its agent section draws; a plugin that says nothing keeps its page', async () => {
    const { HomeApps } = await import('~/modules/home/components/HomeApps');

    const container = await mount(SETTINGS, `Payroll settings of ${AGENT.id}`, [
      createElement(
        'nav',
        { key: 'apps', 'aria-label': 'Apps' },
        createElement(HomeApps, { kind: 'plugin', title: 'Plugins', emptyLabel: 'No plugins' }),
      ),
      await agentRoutes(),
    ]);

    const apps = container.querySelector('nav[aria-label="Apps"]');

    expect(
      [...(apps?.querySelectorAll('a') ?? [])].map((app) => [
        app.textContent,
        app.getAttribute('href'),
      ]),
    ).toEqual([
      ['Tms', '/tms'],
      ['Pms', '/settings/plugins'],
    ]);

    unmount();

    const { AppRoutes } = await import('~/modules/app/AppRoutes');

    await mount('/pms', 'This page does not exist.', createElement(AppRoutes));
    unmount();
    await mount('/tms', 'Trips page', createElement(AppRoutes));
  });
});
