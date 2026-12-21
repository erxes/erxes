// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { AT, button, EMPLOYEE, press } from './employee';
import { mount, setUpSettings, unmount } from './settingsHarness';

const DESK = { id: EMPLOYEE.userId, name: 'Desk', email: null, avatarUrl: null };

const channelOf = (name: string, over: Record<string, unknown> = {}) => ({
  id: `id-${name}`,
  kind: 'channel',
  name,
  visibility: 'public',
  posting: 'everyone',
  archivedAt: null,
  createdAt: AT,
  people: [],
  agents: [] as (typeof DESK)[],
  bridges: [],
  memberCount: 2,
  membership: { role: 'member' },
  canManage: true,
  unreadCount: 0,
  mentionCount: 0,
  ...over,
});

const server = { channels: [] as ReturnType<typeof channelOf>[], down: false };

const Added = z.object({ userIds: z.array(z.string()) });

const agentsIn = (path: string, agents: (typeof DESK)[]) => {
  server.channels = server.channels.map((channel) =>
    path.startsWith(`/core/v1/chat/channels/${channel.id}/members`)
      ? { ...channel, agents }
      : channel,
  );
};

const answer = async (request: Request) => {
  const { pathname } = new URL(request.url);

  if (server.down) {
    return Response.json({ code: 'FORBIDDEN', message: 'Chat is off for you' }, { status: 403 });
  }

  if (request.method === 'POST') {
    const { userIds } = Added.parse(await request.json());

    agentsIn(pathname, userIds.includes(DESK.id) ? [DESK] : []);
  }

  if (request.method === 'DELETE' && pathname.endsWith(`/members/${DESK.id}`)) {
    agentsIn(pathname, []);

    return Response.json({ ok: true });
  }

  return Response.json({ data: pathname === '/core/v1/chat/channels' ? server.channels : [] });
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', answer);
  await import('../agents/AgentChannels');
}, 60_000);

beforeEach(() => {
  Object.assign(server, { channels: [], down: false });
});

afterEach(unmount);

const open = async (text: string) => {
  const { AgentChannels } = await import('../agents/AgentChannels');

  return mount('/ai-team/agent-1', text, [
    createElement('p', { key: 'page' }, 'The page'),
    createElement(AgentChannels, { key: 'channels', userId: DESK.id }),
  ]);
};

const chips = (page: ParentNode) =>
  [...page.querySelectorAll('ul[aria-label="Channels"] a')].map((link) => [
    link.textContent,
    link.getAttribute('href'),
  ]);

const offered = () =>
  [...document.querySelectorAll<HTMLElement>('[cmdk-item], [role="option"]')].map((item) => item);

describe("an AI employee's channels", () => {
  it('links to each channel it answers in, and to no other', async () => {
    server.channels = [
      channelOf('support', { agents: [DESK] }),
      channelOf('leads', { agents: [DESK], canManage: false }),
      channelOf('random'),
      channelOf('old', { agents: [DESK], archivedAt: AT }),
      channelOf('two of us', { kind: 'direct', name: null, agents: [DESK] }),
    ];

    const page = await open('support');

    expect(chips(page)).toEqual([
      ['leads', '/channels/id-leads'],
      ['support', '/channels/id-support'],
    ]);
    expect(button('Remove from #support')).toBeDefined();
    expect(button('Remove from #leads')).toBeUndefined();
  });

  it('adds it to another channel the member may add people to, and takes it out again', async () => {
    server.channels = [
      channelOf('support', { agents: [DESK] }),
      channelOf('sales'),
      channelOf('board', { visibility: 'private', canManage: false }),
    ];

    const page = await open('support');

    await press('Add to a channel');
    await vi.waitFor(() => expect(offered().map((item) => item.textContent)).toEqual(['sales']));
    await act(async () => offered()[0]?.click());
    await vi.waitFor(() => expect(chips(page).map(([name]) => name)).toEqual(['sales', 'support']));
    expect(button('Add to a channel')).toBeUndefined();

    await press('Remove from #support');
    await vi.waitFor(() => expect(chips(page).map(([name]) => name)).toEqual(['sales']));
  });

  it('shows nothing to a member with no channel to show or add to', async () => {
    server.channels = [channelOf('board', { visibility: 'private', canManage: false })];

    const page = await open('The page');

    await vi.waitFor(() => expect(page.textContent).toBe('The page'));
    expect(button('Add to a channel')).toBeUndefined();
  });
});
