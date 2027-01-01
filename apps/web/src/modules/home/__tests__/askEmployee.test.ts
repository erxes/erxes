// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vite-plus/test';
import { EMPLOYEE, LAST_PAGE } from '~/modules/settings/__tests__/employee';
import { mount, setUpSettings, unmount } from '~/modules/settings/__tests__/settingsHarness';

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async () => ({}),
}));

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({
    user: { id: 'u1', fullName: 'Bat' },
    organization: { country: 'MN', currency: 'MNT' },
    permissions: ['assistant.chat'],
  }),
}));

const server = { down: false, sent: [] as unknown[] };

const ANSWERS: Record<string, unknown> = {
  '/core/v1/agents': { data: [EMPLOYEE], pageInfo: LAST_PAGE },
  '/core/v1/assistant/providers': { data: [{ provider: 'openai', label: 'OpenAI' }] },
  '/core/v1/assistant/appearance': { body: 'circle', color: 'ink', expression: 'neutral' },
  '/core/v1/chat/direct': { id: 'dm' },
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', async (request: Request) => {
    const { pathname } = new URL(request.url);

    if (request.method === 'POST') {
      if (server.down)
        return Response.json({ code: 'UNAVAILABLE', message: 'Core is away' }, { status: 503 });

      server.sent.push([pathname.replace('/core/v1/', ''), await request.json()]);
    }

    return Response.json(ANSWERS[pathname] ?? { data: [], pageInfo: LAST_PAGE });
  });
}, 30_000);

beforeEach(() => {
  Object.assign(server, { down: false, sent: [] });
});

afterEach(unmount);

const SENT = [
  ['chat/direct', { userIds: [EMPLOYEE.userId] }],
  ['chat/channels/dm/messages', { body: 'Who owes us?', fileIds: [] }],
];

const press = async (page: HTMLElement, name: string) => {
  const button = await vi.waitFor(() => {
    const found = [...page.querySelectorAll('button')].find(
      (each) => (each.getAttribute('aria-label') ?? each.textContent) === name,
    );

    if (!found) throw new Error(`No button named ${name}`);

    return found;
  });

  await act(async () => button.click());
};

/** Home with the employee picked and a question sent to it. */
const askDesk = async (onAsk: () => void, question = 'Who owes us?') => {
  const { HomeStart } = await import('../components/HomeStart');

  const page = await mount(
    '/',
    'Good',
    createElement(
      Routes,
      null,
      createElement(Route, { path: '/', element: createElement(HomeStart, { onAsk }) }),
      createElement(Route, {
        path: '/ai-team/:id',
        element: createElement('p', null, 'Its own chat'),
      }),
    ),
  );

  await press(page, 'Ask Desk');

  const box = page.querySelector('textarea');

  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
      box,
      question,
    );
    box?.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    box?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });

  return page;
};

it('asks an AI employee in the member’s own chat with it, and opens that chat', async () => {
  const onAsk = vi.fn<() => void>();
  const page = await askDesk(onAsk);

  await vi.waitFor(() => expect(page.textContent).toBe('Its own chat'));
  expect(window.location.pathname).toBe('/ai-team/agent-1');
  expect(server.sent).toEqual(SENT);
  expect(onAsk).not.toHaveBeenCalled();
});

it('keeps a question that could not be sent, to try again', async () => {
  server.down = true;

  const page = await askDesk(() => undefined);

  await vi.waitFor(() => expect(page.querySelector('[role="alert"]')).not.toBeNull());
  server.down = false;
  await press(page, 'Try again');

  await vi.waitFor(() => expect(page.textContent).toBe('Its own chat'));
  expect(server.sent).toEqual(SENT);
});

it('keeps a question longer than a team message, and says by how much', async () => {
  const question = 'x'.repeat(8003);
  const page = await askDesk(() => undefined, question);

  expect(page.textContent).toContain('Too long by 3 characters');
  expect(page.querySelector('textarea')?.value).toBe(question);
  expect(server.sent).toEqual([]);
});
