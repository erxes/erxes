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

const ENTRIES = `/core/v1/assistant/threads/${THREAD}/entries`;

const server = {
  entries: [] as { id: number }[],
  posted: [] as string[],
  messages: [] as object[],
  workflows: [] as object[],
  made: {} as Record<string, unknown>,
  /** The path that fails. */
  down: '',
  /** As many entries as a page of the thread holds. */
  page: 100,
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

const SCHEDULE = { kind: 'schedule', every: 'week', at: '09:00', weekdays: [1, 2, 3, 4, 5] };

/** The job the offer is for, as the member set it up. */
const OWN_DRAFT = workflow({
  name: 'We quote in MNT',
  status: 'draft',
  definition: {
    trigger: SCHEDULE,
    steps: [{ id: 'ai', type: 'ai', agentId: EMPLOYEE.userId, goal: 'We quote in MNT' }],
    reentry: 'once',
  },
});

const ANSWERS: Record<string, () => unknown> = {
  '/core/v1/agents': () => ({ data: [EMPLOYEE], pageInfo: LAST_PAGE }),
  '/core/v1/agents/agent-1/memories': () => ({
    data: [{ id: 'memory-1', key: 'currency', content: 'Prices in MNT', customerId: null }],
  }),
  '/core/v1/chat/channels/dm': () => CHANNEL,
  '/core/v1/chat/channels/dm/messages': () => ({ data: server.messages, pageInfo: LAST_PAGE }),
  '/core/v1/automations': () => ({ data: server.workflows, pageInfo: LAST_PAGE }),
};

/** A page of the thread, the newest first. */
const entriesTo = (last: number) => {
  const rows = server.entries.filter(({ id }) => id <= last).toReversed();

  return { entries: rows.slice(0, server.page), more: rows.length > server.page };
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', async (request: Request) => {
    const { pathname, searchParams } = new URL(request.url);

    if (pathname === server.down)
      return Response.json({ code: 'UNAVAILABLE', message: 'Core is away' }, { status: 503 });

    if (pathname.endsWith('/watch')) return watch();

    if (pathname === ENTRIES)
      return Response.json(entriesTo(Number(searchParams.get('maxEntryId') ?? Infinity)));

    if (request.method === 'POST') server.posted.push(pathname.replace('/core/v1/', ''));

    if (request.method === 'POST' && pathname === '/core/v1/automations') {
      server.made = z.record(z.string(), z.unknown()).parse(await request.json());

      server.workflows = [{ ...workflow(server.made), status: 'draft' }];

      return Response.json(server.workflows[0]);
    }

    if (pathname === '/core/v1/automations/workflow-1') return Response.json(server.workflows[0]);

    if (pathname === '/core/v1/automations/workflow-1/activate') {
      server.workflows = [{ ...workflow(server.made), status: 'active' }];

      return Response.json(server.workflows[0]);
    }

    return Response.json(ANSWERS[pathname]?.() ?? { data: [], pageInfo: LAST_PAGE });
  });
}, 30_000);

beforeEach(() => {
  Object.assign(server, {
    posted: [],
    messages: MESSAGES,
    workflows: [],
    made: {},
    down: '',
    page: 100,
  });
});

afterEach(unmount);

const open = async () => {
  const { ChannelPage } = await import('../ChannelPage');

  return mount('/', 'We quote in MNT', createElement(ChannelPage, { directId: 'dm' }));
};

const shown = (id: string) => document.querySelector(`#message-${id}`)?.textContent ?? '';

const STOP = 'Stop';

const START = 'Yes, every weekday';

const button = (name: string) =>
  [...document.querySelectorAll('button')].find((each) => each.textContent === name);

describe('a direct chat with an AI employee', () => {
  it('shows what it learned with its answer, and never the steps it took', async () => {
    server.entries = [...ANSWERED, ...STOPPED];
    await open();

    await vi.waitFor(() => expect(shown('answer-1')).toContain('Learned: Prices in MNT'));

    for (const id of ['ask-1', 'answer-1', 'ask-2']) {
      expect(shown(id)).not.toContain('step');
      expect(shown(id)).not.toContain('Worked for');
    }
  });

  it('shows what it does now, and the member stops it', async () => {
    server.entries = [...ANSWERED, ...STOPPED];
    await open();

    act(() =>
      live.hear({
        channelId: 'dm',
        threadId: null,
        userId: EMPLOYEE.userId,
        at: new Date().toISOString(),
      }),
    );
    await vi.waitFor(() => expect(button(STOP)).toBeDefined());

    await act(async () => button(STOP)?.click());

    expect(server.posted).toContain(`assistant/threads/${THREAD}/stop`);
    await vi.waitFor(() => expect(button(STOP)).toBeUndefined());
  });

  it('offers to do the first job every weekday, and one click turns that on', async () => {
    server.entries = ANSWERED;
    server.messages = MESSAGES.slice(1);
    await open();

    const offer = 'Do this every weekday at 9:00?';
    await vi.waitFor(() => expect(document.body.textContent).toContain(offer));
    await act(async () => button(START)?.click());
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('Desk now does this by itself'),
    );

    expect(document.body.textContent).not.toContain(offer);
    expect(server.made).toMatchObject({
      name: 'We quote in MNT',
      definition: {
        trigger: SCHEDULE,
        steps: [{ type: 'ai', agentId: EMPLOYEE.userId, goal: 'We quote in MNT' }],
      },
    });
  });

  it('keeps the offer when the job could not be turned on, and tries the same one again', async () => {
    server.entries = ANSWERED;
    server.messages = MESSAGES.slice(1);
    server.down = '/core/v1/automations/workflow-1/activate';
    await open();

    await vi.waitFor(() => expect(button(START)).toBeDefined());
    await act(async () => button(START)?.click());
    await vi.waitFor(() => expect(server.workflows).toMatchObject([{ status: 'draft' }]));
    await vi.waitFor(() => expect(button(START)?.disabled).toBe(false));

    server.down = '';
    await act(async () => button(START)?.click());
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('Desk now does this by itself'),
    );
    expect(server.posted.filter((path) => path === 'automations')).toHaveLength(1);
  });

  it('reads back to the answers on screen, however long the thread is', async () => {
    server.entries = [...ANSWERED, ...STOPPED];
    server.page = 2;
    await open();

    await vi.waitFor(() => expect(shown('answer-1')).toContain('Learned: Prices in MNT'));
  });

  it.each([ENTRIES, '/core/v1/agents'])('says so when %s can’t be read', async (path) => {
    server.entries = ANSWERED;
    server.down = path;
    await open();

    await vi.waitFor(() => expect(document.body.textContent).toContain('Service Unavailable'));

    server.down = '';
    await act(async () => button('Try again')?.click());
    await vi.waitFor(() => expect(shown('answer-1')).toContain('Learned: Prices in MNT'));
    expect(document.body.textContent).not.toContain('Service Unavailable');
  });

  it.each([
    ['the member asked for more', { entries: [...ANSWERED, ...STOPPED], messages: MESSAGES }],
    [
      'the job is longer than a workflow takes',
      { messages: [MESSAGES[1], messageOf('ask-1', 'u1', 'We quote in MNT '.repeat(300))] },
    ],
    ['the member drafted a workflow of their own for it', { workflows: [OWN_DRAFT] }],
  ])('offers no schedule once %s', async (_, chat) => {
    Object.assign(server, { entries: ANSWERED, messages: MESSAGES.slice(1) }, chat);
    await open();
    await vi.waitFor(() => expect(shown('answer-1')).toContain('Learned: Prices in MNT'));

    expect(button(START)).toBeUndefined();
  });
});
