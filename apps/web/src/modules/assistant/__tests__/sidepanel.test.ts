// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { mount, setUpSettings, unmount } from '~/modules/settings/__tests__/settingsHarness';
import { chatBeside, press, seen, tabsOf } from './sidepanelHarness';

const AT = '2026-12-20T08:00:00.000Z';

const subagent = (conversationId: number, title: string, status: string) => ({
  id: `sub-${conversationId}`,
  threadId: 'chat-1',
  actsAs: 'user-9',
  conversationId,
  title,
  status,
  createdAt: AT,
  updatedAt: AT,
});

const server = { wide: true, subagents: [] as ReturnType<typeof subagent>[], reports: 0 };

const madeReport = (at: number) => [
  {
    id: at * 2,
    conversationId: 0,
    kind: 'pi.assistant',
    model: [
      {
        role: 'assistant',
        content: [{ type: 'toolCall', id: `c${at}`, name: 'createArtifact', arguments: {} }],
        stopReason: 'toolUse',
      },
    ],
  },
  {
    id: at * 2 + 1,
    conversationId: 0,
    kind: 'pi.toolResult',
    model: [
      {
        role: 'toolResult',
        toolCallId: `c${at}`,
        toolName: 'createArtifact',
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              format: 'csv',
              title: `Report ${at}`,
              filename: `report-${at}.csv`,
              content: 'Customer\nAda',
            }),
          },
        ],
        isError: false,
      },
    ],
  },
];

/** What a sub-agent answered, or the chat itself, which has only made its reports. */
const viewOf = (conversationId: string | null) => ({
  conversation: { id: Number(conversationId) },
  entries: conversationId
    ? [
        {
          id: 1,
          conversationId: Number(conversationId),
          kind: 'pi.assistant',
          model: [
            {
              role: 'assistant',
              content: [{ type: 'text', text: `Session ${conversationId} is done.` }],
              stopReason: 'stop',
              timestamp: 1_795_554_000_000,
            },
          ],
        },
      ]
    : Array.from({ length: server.reports }, (_, at) => madeReport(at + 1)).flat(),
  docs: {},
});

const watch = (conversationId: string | null) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start: (controller) =>
        controller.enqueue(
          new TextEncoder().encode(
            `event: message\ndata: ${JSON.stringify({ value: viewOf(conversationId) })}\n\n`,
          ),
        ),
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  );

const answer = async (request: Request) => {
  const { pathname, searchParams } = new URL(request.url);

  if (pathname.endsWith('/watch')) return watch(searchParams.get('conversationId'));

  return Response.json({ data: pathname.endsWith('/subagents') ? server.subagents : [] });
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', answer);
  vi.stubGlobal('matchMedia', () => ({
    matches: server.wide,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}, 30_000);

beforeEach(() => {
  Object.assign(server, {
    wide: true,
    reports: 0,
    subagents: [subagent(22, 'Draft the brief', 'working'), subagent(21, 'Score leads', 'done')],
  });
});

afterEach(unmount);

const open = async (search: string) =>
  mount(`/ai-team/agent-1${search}`, 'The chat', await chatBeside({ threadId: 'chat-1' }));

const go = (to: string) =>
  act(async () => {
    window.history.pushState(null, '', to);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

/** Opens the "+" menu and picks from it. */
const add = async (name: string) => {
  await press('Add a panel');

  const item = await vi.waitFor(() => {
    const found = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((one) =>
      one.textContent.startsWith(name),
    );

    if (!found) throw new Error(`No "${name}" in the menu`);

    return found;
  });

  const label = item.textContent;

  await act(async () => item.click());

  return label;
};

describe('the panel beside a chat', () => {
  it('opens on the files, closes, and comes back as it was', async () => {
    await open('?thread=chat-1');
    expect(tabsOf()).toEqual([]);

    await press('Side panel');
    await vi.waitFor(() => expect(tabsOf()).toEqual(['[Files]']));

    await add('Sub-agents');
    expect(tabsOf()).toEqual(['Files', '[Sub-agents]']);

    await press('Side panel');
    expect(tabsOf()).toEqual([]);

    await press('Side panel');
    expect(tabsOf()).toEqual(['Files', '[Sub-agents]']);
  });

  it('closes with its last tab', async () => {
    await open('?thread=chat-1');
    await press('Side panel');
    await vi.waitFor(() => expect(tabsOf()).toEqual(['[Files]']));

    await press('Close Files');
    expect(tabsOf()).toEqual([]);

    await press('Side panel');
    expect(tabsOf()).toEqual(['[Files]']);
  });

  it("lists the chat's sub-agents, says how many work, and opens each beside the chat", async () => {
    const page = await open('?thread=chat-1');

    await press('Side panel');
    await vi.waitFor(() => expect(tabsOf()).toEqual(['[Files]']));
    await seen(document.body, 'No files yet');

    expect(await add('Sub-agents')).toBe('Sub-agents1 working');
    await seen(page, 'Score leads');

    const list = page.querySelector('ul[aria-label="Sub-agents"]');

    expect([...(list?.querySelectorAll('li') ?? [])].map((row) => row.textContent)).toEqual([
      expect.stringMatching(/^Draft the briefWorking/),
      expect.stringMatching(/^Score leadsDone/),
    ]);

    await act(async () => list?.querySelectorAll('button')[1]?.click());
    await seen(page, 'Session 21 is done.');
    expect(tabsOf()).toEqual(['Files', 'Sub-agents', '[Score leads]']);
    expect(page.textContent).toContain('The chat');
    await vi.waitFor(() => expect(window.location.search).toBe('?thread=chat-1&sub=21'));
  });

  it('opens the sub-agent the address names, and the address lets go of it with its tab', async () => {
    const page = await open('?thread=chat-1&sub=21');

    await seen(page, 'Session 21 is done.');
    expect(page.textContent).toContain('The chat');
    await vi.waitFor(() => expect(tabsOf()).toEqual(['[Score leads]']));

    await press('Close Score leads');
    expect(tabsOf()).toEqual([]);
    await vi.waitFor(() => expect(window.location.search).toBe('?thread=chat-1'));
  });

  it('does not cover the chat with a session once the screen is narrow', async () => {
    const page = await open('?thread=chat-1');
    const { paths } = await import('~/lib/paths');

    await press('Side panel');
    await add('Sub-agents');
    await seen(page, 'Score leads');
    await act(async () =>
      page.querySelectorAll<HTMLElement>('ul[aria-label="Sub-agents"] button')[1]?.click(),
    );
    await seen(page, 'Session 21 is done.');
    await vi.waitFor(() => expect(window.location.search).toBe('?thread=chat-1&sub=21'));

    server.wide = false;
    await go(paths.aiTeam.thread('agent-1', 'chat-1'));
    expect(tabsOf()).toEqual([]);

    await press('Side panel');
    await vi.waitFor(() => expect(tabsOf()).toEqual(['Files', '[Sub-agents]', 'Score leads']));
  });

  it("leaves another chat's sub-agent out, and shows it again beside its own chat", async () => {
    const page = await open('?thread=chat-1&sub=21');
    const { paths } = await import('~/lib/paths');

    await seen(page, 'Session 21 is done.');
    await add('Files');
    await vi.waitFor(() => expect(tabsOf()).toEqual(['Score leads', '[Files]']));

    await go(paths.aiTeam.thread('agent-1', 'chat-2'));
    await vi.waitFor(() => expect(tabsOf()).toEqual(['[Files]']));

    await go(paths.aiTeam.thread('agent-1', 'chat-1'));
    await vi.waitFor(() => expect(tabsOf()).toEqual(['Score leads', '[Files]']));
  });
});

const openOwn = async (search: string) =>
  mount(
    `/assistant${search}`,
    'The chat',
    await chatBeside({ threadId: 'chat-1', personal: true }),
  );

const labelled = (name: string) => document.querySelector(`button[aria-label="${name}"]`);

describe("the panel beside the member's own assistant", () => {
  it('has no button while the chat has made nothing', async () => {
    await openOwn('?thread=chat-1');

    expect(labelled('Side panel')).toBeNull();
  });

  it('opens the newest report, and adds only artifacts', async () => {
    server.reports = 1;
    await openOwn('?thread=chat-1');
    await vi.waitFor(() => expect(labelled('Side panel')).not.toBeNull());

    await press('Side panel');
    await vi.waitFor(() => expect(tabsOf()).toEqual(['[Report 1]']));
    expect(labelled('Add a panel')).toBeNull();

    await press('Side panel');
    expect(tabsOf()).toEqual([]);
  });

  it('offers a report that is not open yet, with no files or sub-agents beside it', async () => {
    server.reports = 1;

    const page = await openOwn('?thread=chat-1&sub=21');

    await seen(page, 'Session 21 is done.');
    await vi.waitFor(() => expect(labelled('Add a panel')).not.toBeNull());
    await press('Add a panel');
    await vi.waitFor(() =>
      expect(
        [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent),
      ).toEqual(['Artifacts']),
    );
  });

  it('still opens the sub-agent an old chat links to', async () => {
    const page = await openOwn('?thread=chat-1&sub=21');

    await seen(page, 'Session 21 is done.');
    await vi.waitFor(() => expect(tabsOf()).toEqual(['[Score leads]']));
    expect(labelled('Add a panel')).toBeNull();
  });
});
