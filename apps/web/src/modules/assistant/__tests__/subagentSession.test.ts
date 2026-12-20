// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { mount, setUpSettings, unmount } from '~/modules/settings/__tests__/settingsHarness';
import { transcriptOf } from '../transcriptRows';

const AT = '2026-12-20T08:00:00.000Z';

const said = (id: number, role: string, content: unknown) => ({
  id,
  conversationId: 21,
  kind: role === 'user' ? 'pi.user' : 'pi.assistant',
  model: [{ role, content, stopReason: 'stop', timestamp: 1_795_554_000_000 }],
});

/** The sub-agent's own conversation: the task it was given and what it answered. */
const VIEW = {
  conversation: { id: 21 },
  entries: [
    said(1, 'user', 'Score the twelve leads'),
    said(2, 'assistant', [{ type: 'text', text: 'Twelve leads scored.' }]),
  ],
  docs: {},
};

const server = { status: 'working', watched: [] as string[] };

const watch = () =>
  new Response(
    new ReadableStream<Uint8Array>({
      start: (controller) =>
        controller.enqueue(
          new TextEncoder().encode(`event: message\ndata: ${JSON.stringify({ value: VIEW })}\n\n`),
        ),
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  );

const answer = async (request: Request) => {
  const { pathname, search } = new URL(request.url);

  if (pathname.endsWith('/watch')) {
    server.watched.push(search);

    return watch();
  }

  if (pathname.endsWith('/appearance')) {
    return Response.json({ body: 'circle', color: 'ink', expression: 'neutral' });
  }

  return Response.json({
    data: pathname.endsWith('/subagents')
      ? [
          {
            id: 'sub-21',
            threadId: 'chat-1',
            actsAs: 'user-9',
            conversationId: 21,
            title: 'Score the leads',
            status: server.status,
            createdAt: AT,
            updatedAt: AT,
          },
        ]
      : [],
  });
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', answer);
}, 30_000);

beforeEach(() => {
  Object.assign(server, { status: 'working', watched: [] });
});

afterEach(unmount);

const open = async (text: string) => {
  const { SubagentSessionView } = await import('../SubagentSessionView');

  return mount(
    '/ai-team/agent-9?thread=chat-1&sub=21',
    text,
    createElement(SubagentSessionView, {
      threadId: 'chat-1',
      conversationId: 21,
      parentName: 'Desk',
      parentPath: '/ai-team/agent-9?thread=chat-1',
    }),
  );
};

describe("a sub-agent's session", () => {
  it('follows its own conversation, from the task on, and has no composer', async () => {
    const page = await open('Twelve leads scored.');

    expect(server.watched[0]).toContain('conversationId=21');
    expect(page.textContent).toContain('Score the twelve leads');
    expect(page.querySelector('textarea, [contenteditable="true"]')).toBeNull();
  });

  it('names its state and the way back to the chat that started it', async () => {
    const page = await open('Working');

    await vi.waitFor(() => expect(page.querySelector('h2')?.textContent).toBe('Score the leads'));
    expect(page.textContent).toContain('Temporary sub-agent');

    const back = [...page.querySelectorAll('a')].find(
      (link) => link.textContent === 'Back to Desk',
    );

    expect(back?.getAttribute('href')).toBe('/ai-team/agent-9?thread=chat-1');
  });

  it.each([
    ['done', 'Done'],
    ['failed', 'Failed'],
  ])('says when it is %s', async (status, label) => {
    server.status = status;

    const page = await open(label);

    expect(page.textContent).not.toContain('Working');
  });
});

/** A chat that started a sub-agent: what its call answered, or what it tells while it works. */
const delegating = (output: unknown, live: unknown) => ({
  entries: [
    {
      id: 1,
      kind: 'pi.assistant',
      model: [
        {
          role: 'assistant',
          content: [
            {
              type: 'toolCall',
              id: 'call-1',
              name: 'runSubagent',
              arguments: { title: 'Score the leads', task: 'Score them' },
            },
          ],
          stopReason: 'toolUse',
          timestamp: 1_795_554_000_000,
        },
      ],
    },
    ...(output
      ? [
          {
            id: 2,
            kind: 'pi.toolResult',
            model: [
              {
                role: 'toolResult',
                toolCallId: 'call-1',
                toolName: 'runSubagent',
                content: [{ type: 'text', text: JSON.stringify(output) }],
                isError: false,
              },
            ],
          },
        ]
      : []),
  ],
  docs: live ? { 'pi.live': live } : {},
});

const stepsOf = (view: Parameters<typeof transcriptOf>[0]) =>
  transcriptOf(view)
    .messages.flatMap((message) => (message.role === 'assistant' ? message.rows : []))
    .flatMap((row) => (row.kind === 'steps' ? [row] : []));

describe('the step that started a sub-agent', () => {
  it.each([
    [
      'while it works',
      delegating(null, {
        run: {},
        tools: [{ callId: 'call-1', toolName: 'runSubagent', details: { conversationId: 21 } }],
      }),
    ],
    ['once it ended', delegating({ ok: true, conversationId: 21, text: 'Done' }, null)],
  ])('links to the live session %s', async (_when, view) => {
    const { RunTrace } = await import('../RunTrace');
    const { SubagentSessions } = await import('../SubagentLink');
    const rows = stepsOf(view);

    const page = await mount(
      '/ai-team/agent-9?thread=chat-1',
      'Score the leads',
      createElement(
        SubagentSessions,
        { threadId: 'chat-1', agentId: 'agent-9' },
        createElement(RunTrace, { rows, live: true, startedAt: null, endedAt: null }),
      ),
    );

    const sessions = () => [...page.querySelectorAll('a[href*="sub="]')];

    if (!sessions().length) await act(async () => page.querySelector('button')?.click());

    expect(sessions().map((link) => link.getAttribute('href'))).toEqual([
      '/ai-team/agent-9?thread=chat-1&sub=21',
    ]);
  });
});
