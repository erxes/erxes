// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { i18nReady } from '~/i18n';
import { BrowserNotifyAsk } from '../BrowserNotifyAsk';

/** The browser's notifications: what it answers when asked, and its site settings' state. */
let answer: NotificationPermission = 'denied';

const FakeNotification: {
  permission: NotificationPermission;
  requestPermission: () => Promise<NotificationPermission>;
} = {
  permission: 'default',
  requestPermission: async () => {
    FakeNotification.permission = answer;

    return answer;
  },
};

const siteSetting = Object.assign(new EventTarget(), { state: 'prompt' });

/** Core's notification settings for the member, saved by a PUT. */
let browser = false;

const core = async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = input instanceof Request ? input : new Request(String(input), init);

  if (request.method === 'PUT') browser = true;

  return Response.json({ groups: [], email: false, browser });
};

let root: Root | undefined;
let page: HTMLElement;

const card = () => page.querySelector('section');

const button = (name: string) =>
  [...page.querySelectorAll('button')].find((found) => found.textContent === name);

describe('chat notifications card', () => {
  beforeAll(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal('Notification', FakeNotification);
    vi.stubGlobal('fetch', core);
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: async () => siteSetting },
    });
    await i18nReady;
  });

  afterEach(() => {
    browser = false;
    act(() => root?.unmount());
  });

  it('stays away once turned on, also when the browser forgets its permission', async () => {
    browser = true;
    FakeNotification.permission = 'default';
    page = document.createElement('div');
    root = createRoot(page);

    const client = new QueryClient();

    await act(async () =>
      root?.render(createElement(QueryClientProvider, { client }, createElement(BrowserNotifyAsk))),
    );

    await vi.waitFor(() =>
      expect(client.getQueryCache().getAll()[0]?.state.status).toBe('success'),
    );
    await act(async () => undefined);
    expect(card()).toBeNull();
  });

  it('says where to allow a blocked browser, then turns on once it is allowed', async () => {
    page = document.createElement('div');
    root = createRoot(page);

    await act(async () =>
      root?.render(
        createElement(
          QueryClientProvider,
          { client: new QueryClient() },
          createElement(BrowserNotifyAsk),
        ),
      ),
    );

    await vi.waitFor(() => expect(button('Turn on')).toBeDefined());

    // The member says no in the browser's prompt.
    await act(async () => button('Turn on')?.click());

    await vi.waitFor(() =>
      expect(card()?.textContent).toContain('Your browser blocks notifications from this site.'),
    );
    expect(button('Turn on')).toBeUndefined();

    // The member allows the site in the browser's settings.
    siteSetting.state = 'granted';
    FakeNotification.permission = 'granted';
    answer = 'granted';
    await act(async () => siteSetting.dispatchEvent(new Event('change')));

    await vi.waitFor(() => expect(button('Turn on')).toBeDefined());
    expect(card()?.textContent).not.toContain('blocks');

    await act(async () => button('Turn on')?.click());

    await vi.waitFor(() => expect(card()).toBeNull());
    expect(browser).toBe(true);
  });
});
