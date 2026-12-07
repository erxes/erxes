// @vitest-environment happy-dom
import { act, createElement, StrictMode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import type * as Files from '~/lib/files';
import type * as Attachments from '~/modules/assistant/attachments';
import { MainOnboarding } from '../MainOnboarding';
import {
  AI,
  attach,
  button,
  callsTo,
  click,
  earlier,
  enterSetup,
  made,
  queryClient,
  readinessRows,
  remember,
  render,
  replyInput,
  reset,
  settle,
  setUp,
  STARTED,
  state,
  text,
  type,
  unmount,
} from './onboardingHarness';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

const checking = vi.hoisted(() => ({ gate: null as Promise<void> | null }));

vi.mock('~/modules/assistant/attachments', async (original) => {
  const actual = await original<typeof Attachments>();

  return {
    ...actual,
    checkFile: async (file: File) => {
      await checking.gate;

      return actual.checkFile(file);
    },
  };
});

vi.mock('~/lib/files', async (original) => ({
  ...(await original<typeof Files>()),
  uploadFile: (file: File) => Promise.resolve({ id: `id-${file.name}`, name: file.name }),
}));

beforeAll(setUp);

beforeEach(() => {
  reset();
  checking.gate = null;
});

afterEach(unmount);

const WELCOME = { type: 'data-page', data: { path: '/welcome' } };

const member = (id: number, words: string) => ({
  id,
  kind: 'assistant.user',
  data: [{ type: 'text', text: words }],
});

const said = (id: number, words: string) => ({
  id,
  kind: 'pi.assistant',
  model: [{ role: 'assistant', content: [{ type: 'text', text: words }], stopReason: 'stop' }],
});

const TEAM_FORM = [
  'How big is the team?',
  '',
  '<a2ui>',
  'surface("team")',
  '$/form/size = ["solo"]',
  'root = Card(Column([size, save]))',
  'size = ChoicePicker("Team size", "mutuallyExclusive", [{label: "Just me", value: "solo"}, {label: "2–10", value: "small"}], $/form/size)',
  'save = Button(Text("Save team size"), "primary", Event("team_size", {size: $/form/size}))',
  '</a2ui>',
].join('\n');

const sent = (at: number) => callsTo('/assistant/send')[at];

const csv = (name: string) => new File(['name\nAda'], name, { type: 'text/csv' });

const tiles = () => document.querySelectorAll('li[title$=".csv"]');

const openStudio = async () => {
  state.providers = [AI];
  await render();
  await enterSetup();
  await vi.waitFor(() => expect(text()).toContain('Set up Acme'), { timeout: 10_000 });
};

describe('entering the setup step', () => {
  it('starts the agent once from /welcome, even in StrictMode, with no fixed questions', async () => {
    state.providers = [AI];
    await render(createElement(StrictMode, null, createElement(MainOnboarding)));
    await enterSetup();
    await vi.waitFor(() => expect(text()).toContain('Set up Acme'), { timeout: 10_000 });
    await settle();

    expect(callsTo('/assistant/send')).toEqual([expect.objectContaining(STARTED)]);
    expect(sent(0)).not.toHaveProperty('threadId');

    for (const fixed of ['Sales & CRM', 'Nowhere yet', 'Facebook Messenger', 'Website chat']) {
      expect(text()).not.toContain(fixed);
    }
  });

  it('hides the start message and shows what the owner said after it', async () => {
    state.entries = [
      member(1, 'Start setting up Acme.'),
      said(2, 'What do you sell?'),
      member(3, 'Bikes and repairs'),
    ];
    await openStudio();

    await vi.waitFor(() => expect(text()).toContain('Bikes and repairs'));
    expect(text()).not.toContain('Start setting up Acme.');
  });

  it('keeps an earlier user reply visible when the start message is before the loaded window', async () => {
    state.entries = [member(10, 'Earlier answer'), said(11, 'What else?')];
    state.providers = [AI];
    remember('o1:u1', 2, 'thread-1');
    await render();

    await vi.waitFor(() => expect(text()).toContain('Earlier answer'), { timeout: 10_000 });
  });
});

describe("the agent's options", () => {
  it('sends the picked option with the /welcome page context', async () => {
    state.entries = [member(1, 'Start setting up Acme.'), said(2, TEAM_FORM)];
    await openStudio();
    await vi.waitFor(() => expect(button('Save team size')?.disabled).toBe(false));

    const small = [...document.querySelectorAll('label')].find(
      (label) => label.textContent === '2–10',
    );

    await act(async () => {
      document.getElementById(small?.htmlFor ?? '')?.click();
    });
    await click('Save team size');

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(2));
    expect(sent(1)).toMatchObject({
      threadId: 'thread-1',
      message: {
        parts: [
          { type: 'text' },
          {
            type: 'data-action',
            data: { surfaceId: 'team', name: 'team_size', context: { size: ['small'] } },
          },
          WELCOME,
        ],
      },
    });
  });

  it('forwards ready tray files when clicking a card button and disables it while checking', async () => {
    const gate: { open?: () => void } = {};

    checking.gate = new Promise<void>((resolve) => {
      gate.open = resolve;
    });

    state.entries = [member(1, 'Start setting up Acme.'), said(2, TEAM_FORM)];
    await openStudio();
    await vi.waitFor(() => expect(button('Save team size')?.disabled).toBe(false));

    await attach(csv('clients.csv'));
    await vi.waitFor(() => expect(button('Save team size')?.disabled).toBe(true));

    await act(async () => {
      gate.open?.();
    });
    await vi.waitFor(() => expect(button('Save team size')?.disabled).toBe(false));

    await click('Save team size');

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(2));
    expect(sent(1)).toMatchObject({
      threadId: 'thread-1',
      message: {
        parts: [
          { type: 'text' },
          {
            type: 'data-action',
            data: { surfaceId: 'team', name: 'team_size', context: { size: ['solo'] } },
          },
          WELCOME,
          { type: 'data-files', data: { files: [{ id: 'id-clients.csv' }] } },
        ],
      },
    });
    expect(tiles()).toHaveLength(0);
  });
});

describe('the reply bar', () => {
  it('waits for files being checked, keeps five, and sends them with the page context', async () => {
    const gate: { open?: () => void } = {};

    checking.gate = new Promise<void>((resolve) => {
      gate.open = resolve;
    });

    await openStudio();
    await type(replyInput(), 'Our clients');
    await attach(csv('a.csv'), csv('b.csv'), csv('c.csv'));
    await attach(csv('d.csv'), csv('e.csv'), csv('f.csv'));

    expect(button('Send')?.disabled).toBe(true);

    await act(async () => {
      gate.open?.();
    });
    await vi.waitFor(() => expect(button('Send')?.disabled).toBe(false));
    expect(tiles()).toHaveLength(5);

    await click('Send');

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(2));
    expect(sent(1)).toMatchObject({
      threadId: 'thread-1',
      message: {
        parts: [
          { type: 'text', text: 'Our clients' },
          WELCOME,
          {
            type: 'data-files',
            data: {
              files: ['a', 'b', 'c', 'd', 'e'].map((name) => ({ id: `id-${name}.csv` })),
            },
          },
        ],
      },
    });
    expect(tiles()).toHaveLength(0);
    expect(replyInput()?.value).toBe('');
  });

  it('sends files alone with a default note', async () => {
    await openStudio();
    await attach(csv('clients.csv'));
    await vi.waitFor(() => expect(button('Send')?.disabled).toBe(false));

    await click('Send');

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(2));
    expect(sent(1)).toMatchObject({
      message: {
        parts: [
          { type: 'text', text: 'Here are our files to import.' },
          WELCOME,
          { type: 'data-files', data: { files: [{ id: 'id-clients.csv' }] } },
        ],
      },
    });
  });
});

const exampleSwitch = () => document.querySelector<HTMLElement>('[role="switch"]');

describe('the readiness checklist', () => {
  it('follows what setup saved, adds customers and channels as they arrive, and sets the example data default', async () => {
    state.providers = [AI];
    state.connections = [
      { ...made('c1'), key: 'telegram', status: 'disabled' },
      { ...earlier('c2'), key: 'smtp', status: 'active' },
    ];
    remember('o1:u1', 2, 'thread-1');
    await render();

    await vi.waitFor(() => expect(text()).toContain('Set up Acme'), { timeout: 10_000 });
    await settle();
    expect(readinessRows()).toEqual(['Profile & theme']);
    expect(exampleSwitch()?.getAttribute('aria-checked')).toBe('true');

    state.memories = [made('m1', 'business_profile')];
    state.orgSkills = [made('s1')];
    state.customers = [...state.customers, made('c2'), made('c3')];
    state.connections = [
      ...state.connections,
      { ...made('c4'), key: 'facebook', status: 'active' },
    ];
    await act(() => queryClient.invalidateQueries());

    await vi.waitFor(() => expect(text()).toContain('Acme is set up'));
    expect(readinessRows()).toEqual([
      'Profile & theme',
      'Business profile saved',
      'Workspace skill saved',
      'Customers imported2',
      'Apps connected1',
    ]);
    expect(exampleSwitch()?.getAttribute('aria-checked')).toBe('false');

    await act(async () => {
      exampleSwitch()?.click();
    });

    expect(exampleSwitch()?.getAttribute('aria-checked')).toBe('true');
  });

  it('keeps example data off when the customer lookup fails', async () => {
    state.providers = [AI];
    state.failing.add('/core/v1/customers');
    remember('o1:u1', 2, 'thread-1');
    await render();

    await vi.waitFor(() => expect(text()).toContain('Could not load setup progress'), {
      timeout: 10_000,
    });
    expect(exampleSwitch()?.getAttribute('aria-checked')).toBe('false');
  });
});
