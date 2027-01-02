// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vite-plus/test';
import { AT, LAST_PAGE } from '~/modules/settings/__tests__/employee';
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

const workOf = (id: string, status: string, rest: Record<string, unknown> = {}) => ({
  id,
  agentId: 'user-9',
  agentName: 'Asks',
  status,
  recordName: `Deal ${id}`,
  link: `/deals/${id}`,
  canAnswer: true,
  updatedAt: AT,
  ...rest,
});

const FAILURE = {
  id: 'n1',
  source: 'core',
  kind: 'core.automation.failed',
  title: '“Welcome new leads” failed',
  body: 'The email address is not verified',
  link: '/automations/a1',
  priority: 'high',
  readAt: null,
  data: {},
  createdAt: AT,
};

const server = {
  works: [] as ReturnType<typeof workOf>[],
  sent: [] as string[][],
  /** The list that can't be read. */
  down: '',
  older: [] as object[],
};

const ANSWERS: Record<string, () => unknown> = {
  '/core/v1/assistant/works/given': () => ({ data: server.works, pageInfo: LAST_PAGE }),
  '/core/v1/notifications': () => ({
    data: [FAILURE],
    pageInfo: server.older.length
      ? { ...LAST_PAGE, hasNextPage: true, endCursor: 'n1' }
      : LAST_PAGE,
  }),
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', async (request: Request) => {
    const { pathname, searchParams } = new URL(request.url);

    if (pathname === server.down)
      return Response.json({ code: 'UNAVAILABLE', message: 'Core is away' }, { status: 503 });

    if (searchParams.get('cursor') === 'n1')
      return Response.json({ data: server.older, pageInfo: LAST_PAGE });

    if (request.method === 'POST')
      server.sent.push([pathname.replace('/core/v1/', ''), await request.text()]);

    return Response.json(ANSWERS[pathname]?.() ?? { data: [] });
  });
}, 30_000);

beforeEach(() => {
  Object.assign(server, { works: [], sent: [], down: '', older: [] });
});

afterEach(unmount);

const open = async (text: string) => {
  const { HomeInbox } = await import('../components/HomeInbox');

  return mount('/', text, createElement(HomeInbox));
};

const press = async (page: HTMLElement, name: string) => {
  const button = [...page.querySelectorAll('button')].find((each) => each.textContent === name);

  if (!button) throw new Error(`No button named ${name}`);

  await act(async () => button.click());
};

const say = async (page: HTMLElement, label: string, words: string) => {
  const input = page.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);

  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, words);
    input?.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => input?.form?.requestSubmit());
};

it('takes an answer in the member’s own words, and a finished work as it is', async () => {
  server.works = [
    workOf('w1', 'needs_you', { question: { text: 'Which price?', options: ['Old', 'New'] } }),
    workOf('w2', 'done'),
  ];

  const page = await open('Which price?');

  await say(page, 'Or answer in your own words', 'The one from March');
  await press(page, 'Accept');

  await vi.waitFor(() =>
    expect(server.sent).toEqual([
      ['assistant/works/w1/answer', '{"option":"The one from March"}'],
      ['assistant/works/w2/review', ''],
    ]),
  );
});

it('says which change an answer in the member’s own words is about', async () => {
  const approval = { changeId: 'change-1', effect: 'permanent', facts: [] };

  server.works = [
    workOf('w1', 'needs_you', {
      question: {
        text: 'Delete the tag Old',
        options: ['Approve', 'Always allow', 'Decline'],
        approval,
      },
    }),
  ];

  const page = await open('Delete the tag Old');

  await say(page, 'Or answer in your own words', 'Keep it until spring');

  await vi.waitFor(() =>
    expect(server.sent).toEqual([
      ['assistant/works/w1/answer', '{"option":"Keep it until spring","changeId":"change-1"}'],
    ]),
  );
});

it('sends a work that could not finish back with what to change', async () => {
  server.works = [workOf('w3', 'blocked')];

  const page = await open('Deal w3');

  await press(page, 'Try again');
  await say(page, 'What should it do differently?', 'Skip the archived ones');

  await vi.waitFor(() =>
    expect(server.sent).toEqual([['assistant/works/w3/redo', '{"note":"Skip the archived ones"}']]),
  );
});

it('shows an automation that failed until it is dismissed, and folds a long list', async () => {
  server.works = Array.from({ length: 6 }, (_, index) => workOf(`w${index}`, 'done'));

  const page = await open('Show all 6');
  const finished = () => page.querySelectorAll('section[aria-label="Finished"] li').length;

  expect(page.querySelector('section[aria-label="Needs you"]')?.textContent).toContain('failed');
  expect(finished()).toBe(4);
  await press(page, 'Show all 6');
  expect(finished()).toBe(6);

  const failure = page.querySelector<HTMLElement>('section[aria-label="Needs you"]');

  if (failure) await press(failure, 'Dismiss');

  await vi.waitFor(() => expect(server.sent).toEqual([['notifications/read', '{"ids":["n1"]}']]));
});

it('says what it could not read beside what it could, and reads it again', async () => {
  server.works = [workOf('w1', 'done')];
  server.down = '/core/v1/notifications';

  const page = await open('Service Unavailable');

  await vi.waitFor(() => expect(page.textContent).toContain('Deal w1'));

  server.down = '';
  await press(page, 'Try again');

  await vi.waitFor(() => expect(page.textContent).toContain('failed'));
  expect(page.textContent).not.toContain('Service Unavailable');
});

it('reaches the failures past the first page', async () => {
  server.older = [{ ...FAILURE, id: 'n2', title: '“Old reminders” failed' }];

  const page = await open('Show more');

  await press(page, 'Show more');
  await vi.waitFor(() => expect(page.textContent).toContain('Old reminders'));
  expect(page.textContent).not.toContain('Show more');
});
