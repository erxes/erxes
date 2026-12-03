// @vitest-environment happy-dom
import type { TRecordExtensionProps, TRelationTabProps } from 'erxes-ui';
import { act, createElement } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { renderSettingsRoutes, setUpSettings, unmount } from './settingsHarness';

const Icon = () => null;

const Payroll = ({ contentId }: TRecordExtensionProps) =>
  createElement('p', null, `Payroll settings of ${contentId}`);

const Activity = ({ contentId }: TRelationTabProps) =>
  createElement('p', null, `What payroll did as ${contentId}`);

const Booking = () => createElement('p', null, 'A booking section');

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async (id: string) => ({
    CONFIG: {
      'pms_ui/config': {
        name: 'pms',
        path: 'pms',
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
      'tms_ui/config': {
        name: 'tms',
        path: 'tms',
        recordExtensions: [
          { name: 'booking', hosts: ['pms:room'], title: 'Bookings', icon: Icon, Detail: Booking },
        ],
        relationTabs: [{ name: 'trips', title: 'Trips', icon: Icon, component: Activity }],
      },
    }[id],
  }),
}));

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({ organization: { country: 'MN', currency: 'MNT' } }),
}));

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
  runner: 'pms',
  runners: [{ plugin: 'pms', title: 'Pms' }],
  runsOn: null,
  plugins: [],
  key: { id: 'key-1', updatedAt: AT },
};

const answers: Record<string, unknown> = {
  [`/core/v1/agents/${AGENT.id}`]: AGENT,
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

const tabs = (container: Element) =>
  [...container.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent);

describe("a made agent's page", () => {
  it("shows a plugin's Setup section and tab for the agent, and nothing of a plugin that declares none", async () => {
    const container = await renderSettingsRoutes(
      `/settings/agents/${AGENT.id}`,
      `Payroll settings of ${AGENT.id}`,
    );

    expect(container.textContent).toContain('Payroll');
    expect(container.textContent).not.toContain('A booking section');
    expect(tabs(container)).toEqual(['Setup', 'Access', 'Payroll activity', 'Try it']);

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
