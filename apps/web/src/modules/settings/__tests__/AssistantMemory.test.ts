// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { Outlet } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { renderSettingsRoutes, setUpSettings, unmount } from './settingsHarness';

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({ organization: { country: 'MN', currency: 'MNT' }, user: {} }),
}));

vi.mock('~/modules/app/MainLayout', () => ({ MainLayout: () => createElement(Outlet) }));

const AT = '2026-12-06T08:00:00.000Z';

interface Row {
  id: string;
  key: string;
  content: string;
  source: 'agent' | 'member';
  customerId: null;
  customerName: null;
  createdAt: string;
  updatedAt: string;
}

const state = { enabled: true, rows: [] as Row[], sent: [] as unknown[] };

const contentOf = (body: unknown) =>
  typeof body === 'object' && body !== null && 'content' in body && typeof body.content === 'string'
    ? body.content
    : '';

const answer = async (request: Request) => {
  const { pathname } = new URL(request.url);

  if (pathname === '/core/v1/assistant/memories' && request.method === 'GET') {
    return Response.json({ enabled: state.enabled, data: state.rows });
  }

  if (pathname === '/core/v1/assistant/memories' && request.method === 'PUT') {
    const body: unknown = await request.json();

    const row: Row = {
      id: `m${state.rows.length + 1}`,
      key: 'reply-in-mongolian',
      content: contentOf(body),
      source: 'member',
      customerId: null,
      customerName: null,
      createdAt: AT,
      updatedAt: AT,
    };

    state.sent.push(body);
    state.rows = [row];

    return Response.json(row);
  }

  if (pathname === '/core/v1/assistant/memories/settings') {
    state.enabled = false;

    return Response.json({ enabled: false });
  }

  if (pathname === '/core/v1/plugins') return Response.json({ data: [] });

  if (pathname === '/core/v1/assistant/skills') {
    return Response.json({
      personal: [],
      org: [],
      builtIn: [{ name: 'create-report', description: 'Build an HTML report' }],
      plugin: [],
      canManageOrg: true,
    });
  }

  throw new Error('offline');
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', answer);
});

afterEach(unmount);

const button = (container: Element, text: string) =>
  [...container.querySelectorAll<HTMLButtonElement>('button')].find(
    (candidate) => candidate.textContent === text,
  );

describe('my assistant memory', () => {
  it('starts from an example, lists it as manual, and shows the off strip when turned off', async () => {
    const container = await renderSettingsRoutes(
      '/settings/assistant-memory',
      'Nothing remembered yet',
    );

    await act(async () => button(container, 'Reply in Mongolian')?.click());

    expect(state.sent).toEqual([{ content: 'Reply in Mongolian' }]);
    await vi.waitFor(() => expect(container.textContent).toContain('reply-in-mongolian'));
    expect(container.textContent).toContain('Manual');
    expect(button(container, 'Clear all')).toBeDefined();

    const toggle = container.querySelector<HTMLElement>('[role="switch"]');

    await act(async () => toggle?.click());
    await vi.waitFor(() => expect(container.textContent).toContain('Memory is off'));
    expect(container.textContent).toContain('Reply in Mongolian');
  });
});
