// @vitest-environment happy-dom
import { act, createElement, StrictMode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import type * as Files from '~/lib/files';
import type * as Attachments from '~/modules/assistant/attachments';
import { MainOnboarding } from '../MainOnboarding';
import {
  AI,
  answerBasics,
  attach,
  button,
  callsTo,
  click,
  pick,
  remember,
  render,
  reset,
  settle,
  setUp,
  STARTED,
  state,
  text,
  type,
  unmount,
} from './onboardingHarness';
import { FOCUS, IMPORT, KIND, member, PLAIN_FORM, said } from './studioReplies';

const shownHeadings = () =>
  [...document.querySelectorAll('h2')]
    .filter((heading) => !heading.closest('[hidden]'))
    .map((heading) => heading.textContent);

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

const sent = (at: number) => callsTo('/assistant/send')[at];

const csv = (name: string) => new File(['name\nAda'], name, { type: 'text/csv' });

const tiles = () => document.querySelectorAll('li[title$=".csv"]');

const holdChecks = () => {
  const gate: { open?: () => void } = {};

  checking.gate = new Promise<void>((resolve) => {
    gate.open = resolve;
  });

  return () =>
    act(async () => {
      gate.open?.();
    });
};

const asked = async (reply: string) => {
  state.providers = [AI];
  state.entries = [member(1, 'Start setting up Acme.'), said(2, reply)];
  remember('o1:u1', 2, 'thread-1');
  await render();
};

const action = (surfaceId: string, context: Record<string, unknown>) => ({
  type: 'data-action',
  data: { surfaceId, name: 'onboarding_step', context },
});

describe('entering the setup step', () => {
  it('asks the basics on the page, then starts the agent once with the answers, even in StrictMode', async () => {
    state.providers = [AI];
    await render(createElement(StrictMode, null, createElement(MainOnboarding)));
    await click('Continue');

    await vi.waitFor(() => expect(shownHeadings()).toContain('What kind of business is Acme?'));
    expect(callsTo('/assistant/send')).toEqual([]);

    await answerBasics();
    await vi.waitFor(() => expect(text()).toContain('Acme is ready'), { timeout: 10_000 });
    await settle();

    expect(callsTo('/assistant/send')).toMatchObject([STARTED]);
    expect(sent(0)).not.toHaveProperty('threadId');
  });

  it('takes a written business kind from Other', async () => {
    state.providers = [AI];
    await render();
    await click('Continue');
    await pick('Other');
    await type(document.querySelector('input[placeholder="Write your own"]'), 'Bike repair');
    await click('Continue');
    await pick('Products');
    await click('Make my plan');

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(1));
    expect(sent(0)).toMatchObject({
      message: {
        parts: [
          {
            type: 'text',
            text: 'Start setting up Acme. Business: Bike repair. Set up first: Products.',
          },
          WELCOME,
        ],
      },
    });
  });
});

describe('a form the agent writes without an Ask', () => {
  it('is the page question, its choices drawn as cards, never under a ready heading', async () => {
    await asked(PLAIN_FORM);

    await vi.waitFor(() => expect(text()).toContain('What would you like to set up first?'), {
      timeout: 10_000,
    });

    const cards = [...document.querySelectorAll('[role="checkbox"]')].map(
      (card) => card.textContent,
    );

    expect(cards).toEqual(['Sales pipelines', 'Point of sale']);
    expect(text()).not.toContain('Acme is ready');
  });
});

describe("the agent's options", () => {
  it('sends a single choice the moment it is picked, with the /welcome page context', async () => {
    await asked(KIND);
    await vi.waitFor(() => expect(text()).toContain('What kind of business is Acme?'), {
      timeout: 10_000,
    });
    expect(text()).not.toContain('Acme is ready');

    await pick('Services');

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(1));
    expect(sent(0)).toMatchObject({
      threadId: 'thread-1',
      message: { parts: [{ type: 'text' }, action('setup-kind', { kind: ['services'] }), WELCOME] },
    });
  });

  it('sends a written answer from Other with Enter', async () => {
    await asked(KIND);
    await pick('Other');

    const own = document.querySelector<HTMLInputElement>('input[placeholder="Write your own"]');

    await type(own, 'Bike repair');
    await act(async () => {
      own?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(1));
    expect(sent(0)).toMatchObject({
      message: {
        parts: [{ type: 'text' }, action('setup-kind', { kind: ['Bike repair'] }), WELCOME],
      },
    });
  });

  it('sends every picked focus with its button, and hides the prose around the question', async () => {
    await asked(FOCUS);
    await pick('Products');
    expect(text()).not.toContain('Nice. One more question.');

    await click('Make my plan');

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(1));
    expect(sent(0)).toMatchObject({
      message: {
        parts: [
          { type: 'text' },
          action('setup-focus', { focus: ['contacts', 'products'] }),
          WELCOME,
        ],
      },
    });
  });
});

describe('the file drop', () => {
  it('forwards ready files with the button press and disables it while files upload', async () => {
    const release = holdChecks();

    await asked(IMPORT);
    await vi.waitFor(() => expect(button('Import')?.disabled).toBe(false), { timeout: 10_000 });

    await attach(csv('clients.csv'));
    await vi.waitFor(() => expect(button('Import')?.disabled).toBe(true));

    await release();
    await vi.waitFor(() => expect(button('Import')?.disabled).toBe(false));
    expect(tiles()).toHaveLength(1);

    await click('Import');

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(1));
    expect(sent(0)).toMatchObject({
      threadId: 'thread-1',
      message: {
        parts: [
          { type: 'text' },
          action('setup-import', { customers: 'file' }),
          WELCOME,
          { type: 'data-files', data: { files: [{ id: 'id-clients.csv' }] } },
        ],
      },
    });
    expect(tiles()).toHaveLength(0);
  });

  it('keeps five files and sends them all', async () => {
    await asked(IMPORT);
    await vi.waitFor(() => expect(button('Import')?.disabled).toBe(false), { timeout: 10_000 });

    await attach(csv('a.csv'), csv('b.csv'), csv('c.csv'));
    await attach(csv('d.csv'), csv('e.csv'), csv('f.csv'));
    await vi.waitFor(() => expect(tiles()).toHaveLength(5));
    await vi.waitFor(() => expect(button('Import')?.disabled).toBe(false));

    await click('Import');

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(1));
    expect(sent(0)).toMatchObject({
      message: {
        parts: [
          { type: 'text' },
          action('setup-import', { customers: 'file' }),
          WELCOME,
          {
            type: 'data-files',
            data: { files: ['a', 'b', 'c', 'd', 'e'].map((name) => ({ id: `id-${name}.csv` })) },
          },
        ],
      },
    });
  });
});
