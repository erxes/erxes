import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v7';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, expect, vi } from 'vite-plus/test';
import type { AssistantTab } from '../assistantState';
import { stackRows } from './rowLayout';
import { ASKED, idPart, QUESTION } from './sentEntries';

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({
    user: { id: 'user-1', fullName: 'Saraa Bold', username: null, email: 'saraa@example.com' },
    organization: { country: 'MN' },
    permissions: [],
  }),
}));

export const server = {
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
export const asked = () => ({ ...ASKED, data: [...ASKED.data, idPart(server.sent[0])] });

/** The conversation reaches the chat only when a test says so. */
export const deliver = (entries: unknown[], docs: unknown) => {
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

export const type = async (chat: HTMLElement, text: string) => {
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

export const buttonOf = (chat: HTMLElement, name: string) =>
  [...chat.querySelectorAll('button')].find(
    (each) => (each.getAttribute('aria-label') ?? each.textContent) === name,
  );

export const press = async (chat: HTMLElement, name: string, how: MouseEventInit = {}) => {
  const button = buttonOf(chat, name);

  if (!button) throw new Error(`No button named ${name}`);

  const click = new MouseEvent('click', { bubbles: true, cancelable: true, ...how });

  await act(async () => button.dispatchEvent(click));
};

export const key = (chat: HTMLElement, init: KeyboardEventInit) =>
  act(async () =>
    chat
      .querySelector('textarea')
      ?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })),
  );

/** A blank chat in the side panel, where the question is sent. */
export const sendFirst = async () => {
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

export const times = (chat: HTMLElement, text: string) => chat.textContent.split(text).length - 1;
