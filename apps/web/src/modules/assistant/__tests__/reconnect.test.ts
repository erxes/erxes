// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { useLiveUpdates } from '~/lib/live';
import { conversationOptions, shownView } from '../useThread';

class Stream {
  static all: Stream[] = [];
  static CLOSED = 2;
  readyState = 1;
  private listeners: Record<string, ((event: { type: string; data: string }) => void)[]> = {};

  constructor() {
    Stream.all.push(this);
  }

  addEventListener(type: string, listener: (event: { type: string; data: string }) => void) {
    this.listeners[type] = [...(this.listeners[type] ?? []), listener];
  }

  send(type: string, data: unknown = {}) {
    for (const listener of this.listeners[type] ?? [])
      listener({ type, data: JSON.stringify(data) });
  }

  fail() {
    this.readyState = Stream.CLOSED;
    this.send('error');
  }

  close() {
    this.readyState = Stream.CLOSED;
  }
}

const latest = () => {
  const stream = Stream.all.at(-1);

  if (!stream) throw new Error('no stream opened');

  return stream;
};

const encoder = new TextEncoder();

const api = {
  down: false,
  watches: [] as ReadableStreamDefaultController<Uint8Array>[],
};

const VIEW = {
  conversation: { id: 0 },
  entries: [
    { id: 1, conversationId: 0, kind: 'assistant.user', data: [{ type: 'text', text: 'Hi' }] },
  ],
  docs: {},
};

const watch = () =>
  new Response(
    new ReadableStream<Uint8Array>({
      start: (controller) => {
        api.watches.push(controller);
        controller.enqueue(
          encoder.encode(`event: message\ndata: ${JSON.stringify({ value: VIEW })}\n\n`),
        );
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  );

const answer = async (input: RequestInfo | URL) => {
  const request = input instanceof Request ? input : new Request(String(input));

  if (api.down)
    return new Response('<html>502 Bad Gateway</html>', {
      status: 502,
      headers: { 'content-type': 'text/html' },
    });

  return new URL(request.url).pathname === '/core/v1/assistant/threads/t1/watch'
    ? watch()
    : Response.json({ code: 'NOT_FOUND', message: 'Not found' }, { status: 404 });
};

const Chat = () => {
  useLiveUpdates();

  const conversation = useQuery(conversationOptions('t1'));

  if (conversation.error) return 'Reload conversation';

  return shownView(conversation.data)
    .entries.map((entry) => `entry ${entry.id}`)
    .join(' ');
};

let root: Root | null = null;

beforeAll(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', answer);
  vi.stubGlobal('EventSource', Stream);
  vi.stubGlobal('BroadcastChannel', undefined);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

const open = async () => {
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
        createElement(Chat),
      ),
    ),
  );
  await vi.waitFor(() => expect(Stream.all).toHaveLength(1));
  act(() => latest().send('hello', { mode: 'live' }));
  await vi.waitFor(() => expect(container.textContent).toBe('entry 1'));

  return container;
};

describe('an open chat when the API restarts', () => {
  it('shows the conversation again by itself once the API is back', async () => {
    const chat = await open();
    const dropped = latest();

    api.down = true;
    act(() => {
      for (const controller of api.watches) controller.error(new TypeError('network error'));
      dropped.fail();
    });
    await vi.waitFor(() => expect(chat.textContent).toBe('Reload conversation'));

    api.down = false;
    await vi.waitFor(() => expect(latest()).not.toBe(dropped), { timeout: 3000 });
    act(() => latest().send('hello', { mode: 'live' }));

    await vi.waitFor(() => expect(chat.textContent).toBe('entry 1'));
  });
});
