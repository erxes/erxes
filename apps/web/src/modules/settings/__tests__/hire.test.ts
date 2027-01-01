// @vitest-environment happy-dom
import { Toaster } from 'erxes-ui';
import { act, createElement, Fragment } from 'react';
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

const server = { asked: [] as unknown[], chatDown: false };

const answer = async (request: Request) => {
  const { pathname } = new URL(request.url);

  if (pathname === '/core/v1/roles')
    return Response.json({
      data: [
        { key: 'owner', name: 'Owner', permissions: ['*'] },
        { key: 'member', name: 'Member', permissions: ['contacts.view'] },
      ],
    });

  if (pathname === '/core/v1/agents' && request.method === 'POST') {
    hired.push(await request.json());

    return Response.json(EMPLOYEE);
  }

  if (pathname === '/core/v1/chat/direct')
    return server.chatDown
      ? Response.json({ code: 'UNAVAILABLE', message: 'Chat is away' }, { status: 503 })
      : Response.json({ id: 'dm' });

  if (pathname === '/core/v1/chat/channels/dm/messages') server.asked.push(await request.json());

  return Response.json({ data: [] });
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', answer);
  await import('../agents/NewAgentPage');
}, 30_000);

beforeEach(() => {
  hired.length = 0;
  Object.assign(server, { asked: [], chatDown: false });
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
      Fragment,
      null,
      createElement(Toaster),
      createElement(
        Routes,
        null,
        createElement(Route, { path: '/ai-team/new', element: createElement(NewAgentPage) }),
        createElement(Route, {
          path: '/ai-team/:id',
          element: createElement('p', null, 'Its profile'),
        }),
      ),
    ),
  );
};

describe('hiring an AI employee', () => {
  it('hires with just a name and default role, no upfront prompt required, and opens its profile', async () => {
    const page = await open();

    expect(button('Hire')?.disabled).toBe(true);
    await fill(page.querySelector('input'), 'Maya');
    await act(async () => button('Hire')?.click());
    await vi.waitFor(() => expect(page.textContent).toBe('Its profile'));

    expect(window.location.pathname).toBe(`/ai-team/${EMPLOYEE.id}`);
    expect(hired[0]).not.toHaveProperty('access');
    expect(hired).toEqual([
      expect.objectContaining({
        role: 'member',
        name: 'Maya',
        instructions: '',
        memory: true,
        inTeam: true,
      }),
    ]);
  });

  it('asks it for the first job the member picked, and opens the chat where it answers', async () => {
    const page = await open();

    await fill(page.querySelector('input'), 'Maya');
    await press('Find customers without an owner');
    await act(async () => button('Hire')?.click());
    await vi.waitFor(() => expect(page.textContent).toBe('Its profile'));

    expect(server.asked).toEqual([{ body: 'Find customers without an owner', fileIds: [] }]);
  });

  it('opens its chat and says so when the first job could not be sent', async () => {
    server.chatDown = true;

    const page = await open();

    await fill(page.querySelector('input'), 'Maya');
    await fill(page.querySelector('textarea'), 'Count the customers');
    await act(async () => button('Hire')?.click());
    await vi.waitFor(() => expect(page.textContent).toContain('Its profile'));

    expect(hired).toHaveLength(1);
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('its first job was not sent'),
    );
  });

  it('hires with the face the member picks', async () => {
    const page = await open();

    await fill(page.querySelector('input'), 'Sales assistant');
    await press('Change its look');
    await vi.waitFor(() => expect(button('Violet')).toBeDefined());
    await press('Violet');
    await act(async () => button('Hire')?.click());
    await vi.waitFor(() => expect(page.textContent).toContain('Its profile'));

    expect(hired[0]).not.toHaveProperty('access');
    expect(hired).toEqual([
      expect.objectContaining({
        role: 'member',
        name: 'Sales assistant',
        instructions: '',
        avatarColor: 'violet',
        inTeam: true,
      }),
    ]);
  });
});
