// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { button, EMPLOYEE, fill, press } from './employee';
import { mount, setUpSettings, unmount } from './settingsHarness';

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async () => ({}),
}));

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({
    organization: { country: 'MN', currency: 'MNT' },
    user: { role: 'owner' },
    permissions: [],
  }),
}));

const hired: unknown[] = [];

const answer = async (request: Request) => {
  const { pathname } = new URL(request.url);

  if (pathname === '/core/v1/roles')
    return Response.json({
      data: [
        { key: 'owner', name: 'Owner', permissions: ['*'], grantablePermissions: ['*'] },
        { key: 'member', name: 'Member', permissions: ['contacts.view'], grantablePermissions: [] },
      ],
    });

  if (pathname === '/core/v1/agents' && request.method === 'POST') {
    hired.push(await request.json());

    return Response.json(EMPLOYEE);
  }

  return Response.json({ data: [] });
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', answer);
  await import('../agents/NewAgentPage');
}, 30_000);

beforeEach(() => {
  hired.length = 0;
});

afterEach(unmount);

const open = async () => {
  const { i18n } = await import('~/i18n');
  const { NewAgentPage } = await import('../agents/NewAgentPage');

  await i18n.loadNamespaces('assistant');

  return mount(
    '/ai-team/new',
    'Member',
    createElement(
      Routes,
      null,
      createElement(Route, { path: '/ai-team/new', element: createElement(NewAgentPage) }),
      createElement(Route, {
        path: '/ai-team/:id',
        element: createElement('p', null, 'Its profile'),
      }),
    ),
  );
};

/** The button of the job the member writes: the ready roles name theirs after the role. */
const hireOwn = () =>
  [...document.querySelectorAll('button')].find(
    (each) => each.textContent === 'Hire' && !each.hasAttribute('aria-label'),
  );

describe('hiring an AI employee', () => {
  it('hires a ready role with its own name and face, and opens its profile', async () => {
    const page = await open();

    await press('Hire Sales assistant');
    await vi.waitFor(() => expect(page.textContent).toBe('Its profile'));

    expect(window.location.pathname).toBe(`/ai-team/${EMPLOYEE.id}`);
    expect(hired[0]).not.toHaveProperty('access');
    expect(hired).toEqual([
      expect.objectContaining({
        role: 'member',
        name: 'Sales assistant',
        avatarBody: 'capsule',
        avatarColor: 'amber',
        avatarExpression: 'excited',
        inTeam: true,
      }),
    ]);
  });

  it('names a job the member writes as they type, and hires it with the face they pick', async () => {
    const page = await open();

    expect(hireOwn()?.disabled).toBe(true);
    await fill(page.querySelector('textarea'), 'Check unpaid invoices every morning');
    expect(page.textContent).toContain('Unpaid invoice checker');

    await press('Change its look');
    await vi.waitFor(() => expect(button('Violet')).toBeDefined());
    await press('Violet');
    await act(async () => hireOwn()?.click());
    await vi.waitFor(() => expect(page.textContent).toContain('Its profile'));

    expect(hired[0]).not.toHaveProperty('access');
    expect(hired).toEqual([
      expect.objectContaining({
        role: 'member',
        name: 'Unpaid invoice checker',
        instructions: 'Check unpaid invoices every morning',
        avatarColor: 'violet',
      }),
    ]);
  });
});
