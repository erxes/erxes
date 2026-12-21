import { z } from 'zod';
import { urlOf } from './fakeGateway';

const API = 'https://discord.com/api/v10';

const Body = z.object({ content: z.string(), username: z.string().optional() });

const ThreadBody = z.object({ name: z.string().min(1).max(100) });

interface DiscordPost {
  id: string;
  in: string;
  content: string;
  username?: string;
  files: File[];
}

const refused = (status: number, code: number, message: string) =>
  Response.json({ message, code }, { status });

const unknownChannel = () => refused(404, 10_003, 'Unknown Channel');

const unknownMessage = () => refused(404, 10_008, 'Unknown Message');

const jsonOf = (body: RequestInit['body']): unknown => {
  const text = body instanceof FormData ? body.get('payload_json') : body;

  return typeof text === 'string' ? JSON.parse(text) : {};
};

const filesOf = (body: RequestInit['body']) =>
  body instanceof FormData
    ? [...body.values()].flatMap((value) => (value instanceof File ? [value] : []))
    : [];

export const fakeDiscord = (botId: string) => {
  const channels = new Set<string>();
  const threads = new Map<string, { parent: string; name: string }>();
  const messages = new Map<string, string>();
  const posts: DiscordPost[] = [];
  const calls: string[] = [];
  const withoutThreads = new Set<string>();
  let last = 1000;

  const nextId = () => {
    last += 1;

    return String(last);
  };

  const channel = () => {
    const id = nextId();

    channels.add(id);

    return id;
  };

  const startThread = (parent: string, messageId: string, body: unknown) => {
    if (withoutThreads.has(parent)) return refused(403, 50_013, 'Missing Permissions');

    if (messages.get(messageId) !== parent) return unknownMessage();

    if (threads.has(messageId))
      return refused(400, 160_004, 'A thread has already been created for this message');

    threads.set(messageId, { parent, name: ThreadBody.parse(body).name });

    return Response.json({ id: messageId, parent_id: parent });
  };

  const onChannel = (method: string, id: string, rest: string[], body: unknown) => {
    const [kind, messageId, action] = rest;

    if (kind === 'webhooks')
      return Response.json(method === 'GET' ? [] : { id, name: 'erxes', token: 'hook-token' });

    if (kind === 'messages' && messageId && action === 'threads')
      return startThread(id, messageId, body);

    if (kind === 'messages' && messageId) {
      if (messages.get(messageId) !== id) return unknownMessage();

      messages.delete(messageId);

      return new Response(null, { status: 204 });
    }

    const thread = threads.get(id);

    if (thread) return Response.json({ id, parent_id: thread.parent });

    return channels.has(id) ? Response.json({ id, name: 'general' }) : unknownChannel();
  };

  const onWebhook = (
    method: string,
    place: { parent: string; threadId: string | null; messageId?: string },
    init: RequestInit,
  ) => {
    const { parent, threadId, messageId } = place;

    if (threadId && threads.get(threadId)?.parent !== parent) return unknownChannel();

    const at = threadId ?? parent;

    if (method === 'POST') {
      const id = nextId();

      posts.push({ id, in: at, files: filesOf(init.body), ...Body.parse(jsonOf(init.body)) });
      messages.set(id, at);

      return Response.json({ id });
    }

    const index = posts.findIndex((post) => post.id === messageId && post.in === at);
    const post = posts[index];

    if (!post) return unknownMessage();

    if (method === 'DELETE') posts.splice(index, 1);
    else post.content = Body.parse(jsonOf(init.body)).content;

    return Response.json({ id: post.id });
  };

  const answer = (method: string, url: URL, init: RequestInit) => {
    const [root, id = '', ...rest] = url.pathname.slice('/api/v10/'.length).split('/');

    if (root === 'users') return Response.json({ id: botId, username: 'erxes-bot' });

    if (root === 'channels') return onChannel(method, id, rest, jsonOf(init.body));

    return onWebhook(
      method,
      { parent: id, threadId: url.searchParams.get('thread_id'), messageId: rest[2] },
      init,
    );
  };

  const fetch = (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(urlOf(input));
    const method = init.method ?? 'GET';

    calls.push(`${method} ${url.pathname.slice('/api/v10'.length)}${url.search}`);

    return Promise.resolve(answer(method, url, init));
  };

  return { fetch, calls, posts, threads, messages, withoutThreads, channel, nextId, api: API };
};

type Listener = (event: { data: string; code: number }) => void;

export const fakeSocket = () => {
  const listeners = new Map<string, Listener[]>();

  class Socket {
    static readonly OPEN = 1;
    readonly readyState = 1;

    addEventListener(type: string, listener: Listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    }

    send() {
      return this.readyState;
    }

    close() {
      listeners.clear();

      return this.readyState;
    }
  }

  const dispatch = (type: string, data: unknown) => {
    const frame = JSON.stringify({ op: 0, t: type, d: data });

    for (const listener of listeners.get('message') ?? []) listener({ data: frame, code: 0 });
  };

  return { Socket, dispatch, isOpen: () => listeners.has('message') };
};
