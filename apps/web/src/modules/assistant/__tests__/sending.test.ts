// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v7';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import type { AssistantTab } from '../assistantState';
import { stackRows } from './rowLayout';
import { ASKED, idPart, QUESTION, REPLY, RUNNING, waitingDocs } from './sentEntries';

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({
    user: { id: 'user-1', fullName: 'Saraa Bold', username: null, email: 'saraa@example.com' },
    organization: { country: 'MN' },
    permissions: [],
  }),
}));

const server = {
  /** What the chat sent, and the messages it took back. */
  sent: [] as unknown[],
  takenBack: [] as string[],
  stopped: 0,
  /** Whether sends wait for their answer. */
  held: false,
  /** Sends the server refuses before it takes one. */
  failures: 0,
  watch: null as ReadableStreamDefaultController<Uint8Array> | null,
};

/** The question, as the conversation holds it once the server took it. */
const asked = () => ({ ...ASKED, data: [...ASKED.data, idPart(server.sent[0])] });

/** The conversation reaches the chat only when a test says so. */
const deliver = (entries: unknown[], docs: unknown) => {
  const value = { conversation: { id: 0 }, entries, docs };

  server.watch?.enqueue(
    new TextEncoder().encode(`event: message\ndata: ${JSON.stringify({ value })}\n\n`),
  );
};

const ANSWERS: Record<string, () => Response> = {
  '/core/v1/plugins': () => Response.json({ data: [] }),
  '/core/v1/assistant/providers': () => Response.json({ data: [{ provider: 'openai' }] }),
  '/core/v1/assistant/settings': () =>
    Response.json({ codeMode: false, defaultProvider: null, defaultModel: null }),
  '/core/v1/assistant/models': () =>
    Response.json({
      data: [
        {
          provider: 'openai',
          error: null,
          models: [
            { id: 'gpt-a', family: 'gpt', name: 'GPT A', recommended: true, thinking: null },
          ],
        },
      ],
    }),
  '/core/v1/assistant/send': () => {
    if (server.failures === 0) return Response.json({ threadId: 't1' });

    server.failures -= 1;

    return Response.json({ code: 'INTERNAL_SERVER_ERROR', message: 'Busy' }, { status: 500 });
  },
  '/core/v1/assistant/threads/t1/stop': () => {
    server.stopped += 1;

    return Response.json({ ok: true });
  },
  '/core/v1/assistant/threads/t1/watch': () =>
    new Response(
      new ReadableStream<Uint8Array>({
        start: (controller) => {
          server.watch = controller;
        },
      }),
      { headers: { 'content-type': 'text/event-stream' } },
    ),
};

const answer = async (input: RequestInfo | URL) => {
  const { pathname } = new URL(input instanceof Request ? input.url : String(input));

  if (input instanceof Request && pathname.endsWith('/send')) {
    server.sent.push(await input.json());
    await vi.waitUntil(() => !server.held, 5000);
  }

  if (input instanceof Request && input.method === 'DELETE') {
    server.takenBack.push(pathname);

    return Response.json({ withdrawn: true });
  }

  return (
    ANSWERS[pathname]?.() ??
    Response.json({ code: 'NOT_FOUND', message: 'Not found' }, { status: 404 })
  );
};

let root: Root | undefined;

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('fetch', answer);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  stackRows();
  await Promise.all([import('../Conversation'), import('~/i18n')]);
}, 30_000);

beforeEach(() => {
  server.sent = [];
  server.takenBack = [];
  server.stopped = 0;
  server.held = false;
  server.failures = 0;
  server.watch = null;
});

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

const type = async (chat: HTMLElement, text: string) => {
  const textarea = chat.querySelector('textarea');

  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
      textarea,
      text,
    );
    textarea?.dispatchEvent(new Event('input', { bubbles: true }));
  });

  return textarea;
};

const buttonOf = (chat: HTMLElement, name: string) =>
  [...chat.querySelectorAll('button')].find(
    (each) => (each.getAttribute('aria-label') ?? each.textContent) === name,
  );

const press = async (chat: HTMLElement, name: string) => {
  const button = buttonOf(chat, name);

  if (!button) throw new Error(`No button named ${name}`);

  await act(async () => button.click());
};

/** A blank chat in the side panel, where the question is sent. */
const sendFirst = async () => {
  const { i18n, i18nReady } = await import('~/i18n');
  const { Conversation } = await import('../Conversation');

  await i18nReady;
  await i18n.loadNamespaces('assistant');

  const container = document.createElement('div');
  const started: string[] = [];

  document.body.append(container);
  root = createRoot(container);

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  const draw = (tab: AssistantTab) =>
    root?.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(
          I18nextProvider,
          { i18n },
          createElement(
            BrowserRouter,
            null,
            createElement(
              NuqsAdapter,
              null,
              createElement(Conversation, {
                tab,
                open: true,
                onPage: false,
                onGone: () => undefined,
                onThreadId: (threadId: string) => {
                  started.push(threadId);
                  draw({ ...tab, threadId });
                },
              }),
            ),
          ),
        ),
      ),
    );

  await act(async () => draw({ key: 'tab-1', threadId: null }));
  await vi.waitFor(() => expect(container.textContent).toContain('How can I help?'));

  const textarea = await type(container, QUESTION);

  await act(async () => textarea?.form?.requestSubmit());

  return { chat: container, started };
};

const times = (chat: HTMLElement, text: string) => chat.textContent.split(text).length - 1;

describe('the first message of a chat', () => {
  it('stays on screen, with the chat at work, until the conversation brings it', async () => {
    const { chat, started } = await sendFirst();

    await vi.waitFor(() => expect(started).toEqual(['t1']));
    await vi.waitFor(() => expect(server.watch).not.toBeNull());
    expect(times(chat, QUESTION)).toBe(1);
    expect(chat.textContent).toContain('Working on it');
    expect(chat.textContent).not.toContain('How can I help?');

    await act(async () => deliver([asked()], RUNNING));
    await vi.waitFor(() => expect(chat.querySelector('[data-row]')).not.toBeNull());
    expect(times(chat, QUESTION)).toBe(1);
    expect(chat.textContent).toContain('Working on it');

    await act(async () => deliver([asked(), REPLY], {}));
    await vi.waitFor(() => expect(chat.textContent).toContain('Mostly from Facebook.'));
    expect(times(chat, QUESTION)).toBe(1);
    expect(chat.textContent).not.toContain('Working on it');
  });

  it('stays with what went wrong when it is not sent, and goes out on Try again', async () => {
    server.failures = 1;

    const { chat, started } = await sendFirst();

    await vi.waitFor(() => expect(chat.textContent).toContain('Try again'));
    expect(times(chat, QUESTION)).toBe(1);
    expect(chat.textContent).not.toContain('Working on it');

    const retry = [...chat.querySelectorAll('button')].find((each) =>
      each.textContent.includes('Try again'),
    );

    await act(async () => retry?.click());
    await vi.waitFor(() => expect(started).toEqual(['t1']));
    expect(times(chat, QUESTION)).toBe(1);
    expect(chat.textContent).not.toContain('Try again');
  });
});

const replying = async () => {
  const { chat } = await sendFirst();

  await vi.waitFor(() => expect(server.watch).not.toBeNull());
  await act(async () => deliver([asked()], RUNNING));
  await vi.waitFor(() => expect(chat.textContent).toContain('Working on it'));

  return chat;
};

describe('a message sent while it replies', () => {
  it('steers it now or waits its turn, as the member chooses', async () => {
    const chat = await replying();

    await type(chat, 'Only this year');
    await press(chat, 'Steer now');
    await vi.waitFor(() =>
      expect(server.sent.at(-1)).toMatchObject({ threadId: 't1', whenBusy: 'steer' }),
    );
    await vi.waitFor(() => expect(chat.textContent).toContain('after its current step'));

    await type(chat, 'Then make a chart');
    await press(chat, 'Queue');
    await vi.waitFor(() => expect(server.sent.at(-1)).toMatchObject({ whenBusy: 'followUp' }));
  });

  it('leaves the next one in the box until this one is in', async () => {
    const chat = await replying();

    server.held = true;
    await type(chat, 'Only this year');
    await press(chat, 'Queue');

    const sent = server.sent.length;
    const textarea = await type(chat, 'Then make a chart');

    await act(async () => textarea?.form?.requestSubmit());
    expect(textarea?.value).toBe('Then make a chart');
    expect(server.sent).toHaveLength(sent);

    server.held = false;
    await vi.waitFor(async () => {
      await act(async () => textarea?.form?.requestSubmit());
      expect(server.sent).toHaveLength(sent + 1);
    });
    expect(textarea?.value).toBe('');
  });

  it('is taken back from the list, and comes back to the box when the reply is stopped', async () => {
    const chat = await replying();

    await act(async () => deliver([asked()], waitingDocs('followUp', 'Then make a chart')));
    await vi.waitFor(() => expect(chat.textContent).toContain('Queued, number 1'));

    await press(chat, 'Take back');
    await vi.waitFor(() =>
      expect(server.takenBack).toEqual(['/core/v1/assistant/threads/t1/waiting/5']),
    );

    await act(async () => deliver([asked()], waitingDocs('followUp', 'Then a summary', 6)));
    await vi.waitFor(() => expect(chat.textContent).not.toContain('Then make a chart'));

    // Pressed again before the chat shows it gone, Stop doesn't bring the words twice.
    await press(chat, 'Stop');
    await press(chat, 'Stop');
    await vi.waitFor(() => expect(server.stopped).toBe(2));
    expect(chat.querySelector('textarea')?.value).toBe('Then a summary');
  });

  it('shows one on its way while an older one leaves, and Stop waits for no answer', async () => {
    const chat = await replying();

    await act(async () => deliver([asked()], waitingDocs('followUp', 'Then make a chart')));
    await vi.waitFor(() => expect(chat.textContent).toContain('Queued, number 1'));

    server.held = true;

    await type(chat, 'Then a summary');
    await press(chat, 'Queue');
    await act(async () => deliver([asked()], RUNNING));
    await vi.waitFor(() => expect(chat.textContent).not.toContain('Then make a chart'));
    expect(times(chat, 'Then a summary')).toBe(1);

    await press(chat, 'Stop');
    await vi.waitFor(() => expect(server.stopped).toBe(1));
    expect(chat.querySelector('textarea')?.value).toBe('Then a summary');

    // The same words from elsewhere, which come and go first, are another message.
    await act(async () => deliver([asked()], waitingDocs('followUp', 'Then a summary', 6)));
    await vi.waitFor(() => expect(buttonOf(chat, 'Take back')).toBeDefined());
    await act(async () => deliver([asked()], RUNNING));
    await vi.waitFor(() => expect(buttonOf(chat, 'Take back')).toBeUndefined());

    // It gets in all the same: another Stop doesn't bring its words twice.
    const ours = waitingDocs('followUp', 'Then a summary', 7, idPart(server.sent.at(-1)));

    await act(async () => deliver([asked()], ours));
    await vi.waitFor(() => expect(buttonOf(chat, 'Take back')).toBeDefined());
    await press(chat, 'Stop');
    await vi.waitFor(() => expect(server.stopped).toBe(2));
    expect(chat.querySelector('textarea')?.value).toBe('Then a summary');

    // It starts no reply of its own either.
    server.held = false;
    await vi.waitFor(() => expect(server.stopped).toBe(3));

    // Those words from elsewhere come back too.
    await act(async () => deliver([asked()], RUNNING));
    await vi.waitFor(() => expect(buttonOf(chat, 'Take back')).toBeUndefined());
    await act(async () => deliver([asked()], waitingDocs('followUp', 'Then a summary', 8)));
    await vi.waitFor(() => expect(buttonOf(chat, 'Take back')).toBeDefined());
    await press(chat, 'Stop');
    expect(chat.querySelector('textarea')?.value).toBe('Then a summary\n\nThen a summary');
  });
});
