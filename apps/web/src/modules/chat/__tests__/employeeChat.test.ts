// @vitest-environment happy-dom
import type { StreamTyping } from '@erxes/core-contract';
import { act, createElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { AT, EMPLOYEE, LAST_PAGE } from '~/modules/settings/__tests__/employee';
import { mount, setUpSettings, unmount } from '~/modules/settings/__tests__/settingsHarness';

const live = vi.hoisted(() => ({ hear: (_typing: StreamTyping): void => undefined }));

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async () => ({}),
}));

vi.mock('~/lib/live', async (load) => ({
  ...(await load<object>()),
  onTyping: (listener: (typing: StreamTyping) => void) => {
    live.hear = listener;

    return () => undefined;
  },
}));

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({
    user: { id: 'u1', fullName: 'Bat' },
    organization: { country: 'MN', currency: 'MNT', timezone: 'Asia/Ulaanbaatar' },
    permissions: ['assistant.chat'],
  }),
}));

const THREAD = 'thread-1';

const CHANNEL = {
  id: 'dm',
  kind: 'direct',
  memberCount: 2,
  membership: { role: 'member', lastReadAt: AT },
  bridges: [],
  people: [{ id: EMPLOYEE.userId, name: EMPLOYEE.name, kind: 'agent' }],
  canPost: true,
  assistantThreadId: THREAD,
};

const messageOf = (id: string, userId: string, body: string, answerId: string | null = null) => ({
  id,
  channelId: 'dm',
  threadId: null,
  userId,
  kind: 'message',
  source: 'erxes',
  body,
  answerId,
  mentions: [],
  fileIds: [],
  artifacts: [],
  sections: [],
  reactions: [],
  repliers: [],
  replyCount: 0,
  person: { id: userId, name: userId === EMPLOYEE.userId ? EMPLOYEE.name : 'Bat' },
  createdAt: AT,
});

const asked = (id: number, messageId: string) => ({
  id,
  kind: 'assistant.user',
  data: [
    { type: 'text', text: messageId },
    { type: 'data-chat', data: { messageId } },
  ],
});

const said = (id: number, ...content: Record<string, unknown>[]) => ({
  id,
  kind: 'pi.assistant',
  model: [{ role: 'assistant', content, stopReason: 'stop' }],
});

const call = (id: string, name: string, args: Record<string, unknown>) => ({
  type: 'toolCall',
  id,
  name,
  arguments: args,
});

const result = (id: number, toolCallId: string, value: unknown) => ({
  id,
  kind: 'pi.toolResult',
  model: [
    {
      role: 'toolResult',
      toolCallId,
      toolName: 'tool',
      content: [{ type: 'text', text: JSON.stringify(value) }],
      isError: false,
    },
  ],
});

const LEARNED = {
  ok: true,
  id: 'memory-1',
  key: 'currency',
  content: 'Prices in MNT',
  before: null,
};

const ANSWERED = [
  asked(1, 'ask-1'),
  said(2, call('c1', 'remember', { key: 'currency', content: 'Prices in MNT' })),
  result(3, 'c1', LEARNED),
  said(4, { type: 'text', text: 'Noted.' }),
];

const STOPPED = [asked(5, 'ask-2'), said(6, call('c2', 'searchApi', { query: 'deals' }))];

const server = {
  entries: [] as object[],
  posted: [] as string[],
  messages: [] as object[],
  workflows: [] as object[],
  made: {} as Record<string, unknown>,
};

/** The thread as the employee works in it, until the page lets go. */
const watch = () =>
  new Response(
    new ReadableStream<Uint8Array>({
      start: (controller) => {
        const value = {
          conversation: { id: 1 },
          entries: server.entries,
          docs: { 'pi.live': { run: { taskId: 'run-1' } } },
        };

        controller.enqueue(
          new TextEncoder().encode(`event: message\ndata: ${JSON.stringify({ value })}\n\n`),
        );
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  );

const MESSAGES = [
  messageOf('ask-2', 'u1', 'List the deals'),
  messageOf('answer-1', EMPLOYEE.userId, 'Noted.', `${THREAD}:4`),
  messageOf('ask-1', 'u1', 'We quote in MNT'),
];

const workflow = (made: Record<string, unknown>) => ({
  ...made,
  id: 'workflow-1',
  kind: 'ai',
  stats: { running: 0 },
  nextRunAt: null,
});

const ANSWERS: Record<string, () => unknown> = {
  '/core/v1/agents': () => ({ data: [EMPLOYEE], pageInfo: LAST_PAGE }),
  '/core/v1/agents/agent-1/memories': () => ({
    data: [{ id: 'memory-1', key: 'currency', content: 'Prices in MNT', customerId: null }],
  }),
  '/core/v1/chat/channels/dm': () => CHANNEL,
  '/core/v1/chat/channels/dm/messages': () => ({ data: server.messages, pageInfo: LAST_PAGE }),
  '/core/v1/automations': () => ({ data: server.workflows, pageInfo: LAST_PAGE }),
  [`/core/v1/assistant/threads/${THREAD}/entries`]: () => ({
    entries: server.entries.toReversed(),
    more: false,
  }),
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', async (request: Request) => {
    const { pathname } = new URL(request.url);

    if (pathname.endsWith('/watch')) return watch();

    if (request.method === 'POST') server.posted.push(pathname.replace('/core/v1/', ''));

    if (request.method === 'POST' && pathname === '/core/v1/automations') {
      server.made = z.record(z.string(), z.unknown()).parse(await request.json());

      return Response.json({ id: 'workflow-1', status: 'draft' });
    }

    if (pathname === '/core/v1/automations/workflow-1/activate') {
      server.workflows = [{ ...workflow(server.made), status: 'active' }];

      return Response.json(server.workflows[0]);
    }

    return Response.json(ANSWERS[pathname]?.() ?? { data: [], pageInfo: LAST_PAGE });
  });
}, 30_000);

beforeEach(() => {
  Object.assign(server, { posted: [], messages: MESSAGES, workflows: [], made: {} });
});

afterEach(unmount);

const open = async () => {
  const { ChannelPage } = await import('../ChannelPage');

  return mount('/', 'We quote in MNT', createElement(ChannelPage, { directId: 'dm' }));
};

const shown = (id: string) => document.querySelector(`#message-${id}`)?.textContent ?? '';

const STOP = 'Stop';

const button = (name: string) =>
  [...document.querySelectorAll('button')].find((each) => each.textContent === name);

describe('a direct chat with an AI employee', () => {
  it('shows what it did and learned with its answer, and a stopped one’s steps with the ask', async () => {
    server.entries = [...ANSWERED, ...STOPPED];
    await open();

    await vi.waitFor(() => expect(shown('answer-1')).toContain('Learned: Prices in MNT'));
    expect(shown('ask-1')).not.toContain('step');
    expect(shown('ask-2')).toContain('1 step');
  });

  it('shows what it does now, and the member stops it', async () => {
    server.entries = [...ANSWERED, ...STOPPED];
    await open();
    await vi.waitFor(() => expect(shown('ask-2')).toContain('1 step'));

    act(() =>
      live.hear({
        channelId: 'dm',
        threadId: null,
        userId: EMPLOYEE.userId,
        at: new Date().toISOString(),
      }),
    );
    await vi.waitFor(() => expect(shown('ask-2')).not.toContain('1 step'));

    await act(async () => button(STOP)?.click());

    expect(server.posted).toContain(`assistant/threads/${THREAD}/stop`);
    await vi.waitFor(() => expect(button(STOP)).toBeUndefined());
    expect(shown('ask-2')).toContain('1 step');
  });

  it('offers to do the first job every weekday, and one click turns that on', async () => {
    server.entries = ANSWERED;
    server.messages = MESSAGES.slice(1);
    await open();

    const offer = 'Do this every weekday at 9:00?';
    await vi.waitFor(() => expect(document.body.textContent).toContain(offer));
    await act(async () => button('Yes, every weekday')?.click());
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('Desk now does this by itself'),
    );

    expect(document.body.textContent).not.toContain(offer);
    expect(server.made).toMatchObject({
      name: 'We quote in MNT',
      definition: {
        trigger: { kind: 'schedule', every: 'week', at: '09:00', weekdays: [1, 2, 3, 4, 5] },
        steps: [{ type: 'ai', agentId: EMPLOYEE.userId, goal: 'We quote in MNT' }],
      },
    });
  });

  it('offers nothing once the member asked for more', async () => {
    server.entries = [...ANSWERED, ...STOPPED];
    await open();
    await vi.waitFor(() => expect(shown('ask-2')).toContain('1 step'));

    expect(button('Yes, every weekday')).toBeUndefined();
  });
});
