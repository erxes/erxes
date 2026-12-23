// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { automationOf, button, EMPLOYEE, press } from '~/modules/settings/__tests__/employee';
import { mount, setUpSettings, unmount } from '~/modules/settings/__tests__/settingsHarness';

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async () => ({}),
}));

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({
    user: { id: 'u1' },
    organization: { id: 'o1', name: 'Acme', timezone: 'Asia/Ulaanbaatar' },
    permissions: [],
  }),
}));

const WORKFLOW = automationOf();

const ORPHAN = automationOf({
  id: 'orphan',
  name: 'Nobody does it yet',
  definition: {
    trigger: { kind: 'manual' },
    steps: [{ id: 'ai', type: 'ai', agentId: '', goal: '' }],
    reentry: 'always',
  },
});

const FLOW = automationOf({
  id: 'plain',
  name: 'Welcome note',
  kind: 'flow',
  definition: {
    trigger: { kind: 'event', event: 'core.customer.created' },
    steps: [{ id: 'note', type: 'action', action: 'core.note.add', input: { body: 'Hi' } }],
    reentry: 'always',
  },
});

const ANSWERS: Record<string, unknown> = {
  '/core/v1/automations': { data: [WORKFLOW, ORPHAN, FLOW] },
  [`/core/v1/automations/${WORKFLOW.id}`]: WORKFLOW,
  [`/core/v1/automations/${ORPHAN.id}`]: ORPHAN,
  '/core/v1/automations/catalog': { triggers: [], actions: [] },
  '/core/v1/agents': { data: [EMPLOYEE] },
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', async (request: Request) =>
    Response.json(ANSWERS[new URL(request.url).pathname] ?? { data: [] }),
  );
  await import('../AutomationsRoutes');
  // The builder is lazy: loaded here, its import does not count against what a test waits for.
  await import('../AutomationEditorPage');
}, 30_000);

afterEach(unmount);

const open = async (path: string, text: string) => {
  const { AutomationsRoutes } = await import('../AutomationsRoutes');

  return mount(
    path,
    text,
    createElement(
      Routes,
      null,
      createElement(Route, { path: '/automations/*', element: createElement(AutomationsRoutes) }),
    ),
  );
};

const crumbs = (page: Element) =>
  [...page.querySelectorAll('nav[aria-label="Breadcrumb"] a')].map((link) => [
    link.textContent,
    link.getAttribute('href'),
  ]);

const remove = () =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (each) => each.textContent === 'Delete',
  );

describe('automations', () => {
  it('lists the flows and AI workflows nobody does yet, and leaves the rest to their employee', async () => {
    const page = await open('/automations', 'Welcome note');

    expect(page.textContent).toContain(ORPHAN.name);
    expect(page.textContent).not.toContain(WORKFLOW.name);
    expect(page.querySelector('[role="tablist"]')).toBeNull();
    expect(button('New automation') ?? button('New')).toBeDefined();
    expect(button('New AI workflow')).toBeUndefined();
  });

  it("leads from an AI workflow back to its employee's workflows", async () => {
    const page = await open(`/automations/${WORKFLOW.id}`, EMPLOYEE.name);

    expect(crumbs(page)).toEqual([
      ['Desk', '/ai-team/agent-1'],
      ['Workflows', '/ai-team/agent-1?tab=workflows'],
    ]);
  });

  it("goes to its employee's workflows once an AI workflow is deleted", async () => {
    await open(`/automations/${WORKFLOW.id}`, EMPLOYEE.name);
    await press('More');

    await vi.waitFor(() => expect(remove()).toBeDefined());
    await act(async () => remove()?.click());
    await vi.waitFor(() => expect(button('Confirm')).toBeDefined());
    await press('Confirm');

    await vi.waitFor(() =>
      expect(`${window.location.pathname}${window.location.search}`).toBe(
        `/ai-team/${EMPLOYEE.id}?tab=workflows`,
      ),
    );
  });

  it('leads from an AI workflow nobody does yet to the list it is on', async () => {
    const page = await open(`/automations/${ORPHAN.id}`, 'Automations');

    expect(crumbs(page)).toEqual([['Automations', '/automations']]);
  });
});
