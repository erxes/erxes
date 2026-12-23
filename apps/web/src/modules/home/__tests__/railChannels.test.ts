// @vitest-environment happy-dom
import { Sidebar } from 'erxes-ui';
import { createElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { AT, press } from '~/modules/settings/__tests__/employee';
import { mount, setUpSettings, unmount } from '~/modules/settings/__tests__/settingsHarness';

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async () => ({}),
}));

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => false,
  useSession: () => ({
    user: { id: 'u1', fullName: 'Bat' },
    organization: { country: 'MN', currency: 'MNT' },
    permissions: [],
  }),
}));

const channelOf = (name: string, over: Record<string, unknown> = {}) => ({
  id: `id-${name}`,
  kind: 'channel',
  name,
  visibility: 'public',
  posting: 'everyone',
  archivedAt: null,
  createdAt: AT,
  people: [],
  bridges: [],
  memberCount: 2,
  membership: { role: 'member' },
  unreadCount: 0,
  mentionCount: 0,
  ...over,
});

const server = { channels: [] as ReturnType<typeof channelOf>[] };

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', async (request: Request) =>
    Response.json({
      data: new URL(request.url).pathname === '/core/v1/chat/channels' ? server.channels : [],
    }),
  );
}, 30_000);

beforeEach(() => {
  server.channels = [];
});

afterEach(unmount);

const rail = async (path: string, text: string) => {
  const { RailChannels } = await import('../components/RailChannels');

  return mount(path, text, createElement(Sidebar.Provider, null, createElement(RailChannels)));
};

const row = (page: ParentNode, name: string) =>
  page.querySelector(`a[href="/channels/id-${name}"]`)?.closest('li');

describe("the team's channels in Home's rail", () => {
  it('lists the open channels by name, marks the one on screen, and says what is new', async () => {
    server.channels = [
      channelOf('sales', { unreadCount: 3, mentionCount: 2 }),
      channelOf('general', { unreadCount: 1 }),
      channelOf('old', { archivedAt: AT }),
      channelOf('two of us', { kind: 'direct', name: null }),
    ];

    const page = await rail('/channels/id-general', 'general');
    const links = [...page.querySelectorAll('a')];

    expect(links.map((link) => link.textContent)).toEqual(['general', 'sales']);
    expect(links.map((link) => link.getAttribute('data-active'))).toEqual(['true', 'false']);
    expect(row(page, 'sales')?.textContent).toBe('sales2');
    expect(row(page, 'general')?.querySelector('[data-sidebar="menu-badge"]')).not.toBeNull();
    expect(page.textContent).not.toContain('Browse channels');
  });

  it('offers a member with no channels to browse them, or to make one', async () => {
    await rail('/', 'Browse channels');

    await press('Browse channels');
    await vi.waitFor(() =>
      expect(document.querySelector('[role="dialog"] h2')?.textContent).toBe('Browse channels'),
    );
    await press('New channel');
    await vi.waitFor(() =>
      expect(document.querySelector('[role="dialog"] h2')?.textContent).toBe('Create a channel'),
    );
  });
});
