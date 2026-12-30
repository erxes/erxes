// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getDefaultStore } from 'jotai';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { orpc } from '@erxes/core-contract/client';
import { i18n, i18nReady } from '~/i18n';
import { chatOpenState, chatViewState } from '~/modules/chat/chatState';
import { useSeenReply } from '~/modules/assistant/useSeenReply';
import { useDesktopNotifications } from '../useDesktopNotifications';

const popups: { title: string; body?: string }[] = [];

class FakePopup extends EventTarget {
  static permission = 'granted';

  constructor(title: string, options?: { body?: string }) {
    super();
    popups.push({ title, body: options?.body });
  }

  close() {
    return undefined;
  }
}

const confirmed = {
  id: 'n1',
  source: 'pms',
  kind: 'pms.reservation.confirmed',
  title: 'Reservation RS-000123 confirmed',
  body: null,
  link: null,
  data: {
    text: { title: 'Reservation {{number}} confirmed', values: { number: 'RS-000123' } },
  },
};

/** What core answers: the inbox, the settings, and the plugin registry when the test lets it. */
let inbox: unknown[] = [];
let inboxReads = 0;
let hasNextPage = false;
let answerPlugins: () => void = () => undefined;

const pluginsAnswered = new Promise<void>((resolve) => {
  answerPlugins = resolve;
});

const core = async (input: RequestInfo | URL) => {
  const url = input instanceof Request ? input.url : String(input);

  if (url.endsWith('/seen')) return Response.json({ ok: true });

  if (url.includes('/notifications/settings')) {
    return Response.json({ groups: [], email: false, browser: true });
  }

  if (url.includes('/plugins')) {
    await pluginsAnswered;

    return Response.json({
      data: [
        {
          name: 'pms',
          manifest: {
            translations: {
              mn: { 'Reservation {{number}} confirmed': '{{number}} захиалга баталгаажлаа' },
            },
          },
        },
      ],
    });
  }

  inboxReads += 1;

  const unread = new URL(url, 'http://localhost').searchParams.get('unread') === 'true';

  const data = unread
    ? inbox.filter((row) => !(row && typeof row === 'object' && 'readAt' in row && row.readAt))
    : inbox;

  return Response.json({
    data: data.slice(0, 20),
    totalCount: data.length,
    pageInfo: { hasNextPage },
  });
};

const Popups = () => {
  useSeenReply('focused', 12);
  useDesktopNotifications();

  return null;
};

let root: Root | undefined;

const mountPopups = async () => {
  const client = new QueryClient();
  const reads = inboxReads;
  await client.query(orpc.notifications.settings.queryOptions());
  popups.length = 0;
  root = createRoot(document.createElement('div'));

  await act(async () =>
    root?.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(MemoryRouter, null, createElement(Popups)),
      ),
    ),
  );
  await vi.waitFor(() => expect(inboxReads).toBeGreaterThan(reads));

  return client;
};

describe('desktop notifications', () => {
  beforeAll(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal('Notification', FakePopup);
    vi.stubGlobal('fetch', core);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await i18nReady;
    await i18n.changeLanguage('mn');
  });

  afterEach(async () => {
    act(() => root?.unmount());
    hasNextPage = false;
    await i18n.changeLanguage('en');
  });

  it('pops a plugin’s notification up in the member’s language, once its words are there', async () => {
    const client = await mountPopups();

    inbox = [confirmed];
    await act(async () => client.refetchQueries({ queryKey: orpc.notifications.key() }));

    // The plugin's translations have not arrived: nothing is shown in English meanwhile.
    expect(popups).toEqual([]);

    await act(async () => answerPlugins());

    await vi.waitFor(() =>
      expect(popups).toEqual([{ title: 'RS-000123 захиалга баталгаажлаа', body: undefined }]),
    );
  });

  it('pops chat up with erxes in front, except the conversation chat is showing', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');

    vi.spyOn(document, 'hasFocus').mockReturnValue(true);

    // Chat open on #general, as the member left it.
    getDefaultStore().set(chatOpenState, true);
    getDefaultStore().set(chatViewState, {
      channelId: 'general',
      thread: null,
      details: null,
      artifact: null,
    });

    const client = await mountPopups();

    inbox = [
      chat('m1', 'core.chat.mentioned', '/chat/general', 'in the open conversation'),
      chat('m2', 'core.chat.mentioned', '/chat/sales?thread=t1', 'in another channel'),
      chat('m3', 'core.chat.direct', '/chat/dm1', 'a direct message'),
      chat('m5', 'core.chat.agent_reply', '/chat/general', 'agent in open conversation'),
      chat('m6', 'core.chat.agent_reply', '/chat/dm-agent', 'an AI employee reply'),
      chat('a1', 'core.assistant.work', '/contacts/c2', 'updated'),
      chat('a2', 'core.assistant.escalation', '/contacts/c2', 'needs help'),
      chat('a3', 'core.assistant.limit', '/settings/agents/a', 'limit'),
      chat('a4', 'core.assistant.reply', '/assistant?thread=t1', 'ready'),
      {
        ...chat('a5', 'core.assistant.reply', '/assistant?thread=focused', 'already looking'),
        entityId: 'focused',
        data: { answer: 12 },
      },
      chat('w1', 'core.automation.message', '/automations/w', 'a message'),
      chat('w2', 'core.automation.failed', '/automations/w', 'a failure'),
      chat('w3', 'core.automation.finished', '/assistant?thread=t2', 'a finished run'),
      { ...chat('m4', 'core.note.mentioned', '/contacts/c1', 'a note'), entityType: 'note' },
    ];
    await act(async () => client.refetchQueries({ queryKey: orpc.notifications.key() }));

    await vi.waitFor(() =>
      expect(popups.map((popup) => popup.body)).toEqual([
        'in another channel',
        'a direct message',
        'an AI employee reply',
        'updated',
        'needs help',
        'limit',
        'ready',
        'a message',
        'a failure',
        'a finished run',
      ]),
    );

    visibility.mockReturnValue('hidden');
  });

  it('pops everything up while erxes is visible but another window has the focus', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const focus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);

    inbox = [];
    const client = await mountPopups();

    inbox = [chat('u1', 'core.note.mentioned', '/contacts/c1', 'a note')];
    await act(async () => client.refetchQueries({ queryKey: orpc.notifications.key() }));

    await vi.waitFor(() => expect(popups.map((popup) => popup.body)).toEqual(['a note']));

    visibility.mockReturnValue('hidden');
    focus.mockReturnValue(true);
  });

  it('does not reannounce old unread replies when newer ones are read', async () => {
    hasNextPage = true;
    inbox = [reply('current', '2026-01-02T00:00:00.000Z')];
    const client = await mountPopups();
    inbox = [reply('new', '2026-01-03T00:00:00.000Z'), reply('old', '2026-01-01T00:00:00.000Z')];
    await act(async () => client.refetchQueries({ queryKey: orpc.notifications.key() }));
    await vi.waitFor(() => expect(popups.map((popup) => popup.body)).toEqual(['new']));
  });

  it('finds an unread alert behind a page of notifications read on another device', async () => {
    inbox = [];
    const client = await mountPopups();
    inbox = [
      ...Array.from({ length: 20 }, (_, i) => ({
        ...reply('read' + i, '2026-01-03T00:00:00.000Z'),
        readAt: '2026-01-04T00:00:00.000Z',
      })),
      reply('missed', '2026-01-02T00:00:00.000Z'),
    ];
    await act(async () => client.refetchQueries({ queryKey: orpc.notifications.key() }));
    await vi.waitFor(() => expect(popups.map((popup) => popup.body)).toEqual(['missed']));
  });

  it('announces an earlier transaction that commits after an unpaginated baseline', async () => {
    const current = reply('current', '2026-01-02T00:00:00.000Z');
    inbox = [current];
    const client = await mountPopups();
    inbox = [
      { ...current, readAt: '2026-01-03T00:00:00.000Z' },
      reply('late', '2026-01-01T00:00:00.000Z'),
    ];
    await act(async () => client.refetchQueries({ queryKey: orpc.notifications.key() }));
    await vi.waitFor(() => expect(popups.map((popup) => popup.body)).toEqual(['late']));
  });
});

/** A core notification about a chat message, or (`core.note.mentioned`) not about chat. */
const chat = (id: string, kind: string, link: string, body: string) => ({
  id,
  source: 'core',
  kind,
  title: 'Batzorig mentioned you',
  body,
  link,
  data: {},
});

const reply = (id: string, createdAt: string) => ({
  ...chat(id, 'core.assistant.reply', '/assistant?thread=' + id, id),
  createdAt,
});
