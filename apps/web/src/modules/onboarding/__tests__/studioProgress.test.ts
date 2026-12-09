// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { orpc } from '@erxes/core-contract/client';
import {
  AI,
  button,
  callsTo,
  click,
  enterSetup,
  holdWatch,
  planSteps,
  queryClient,
  remember,
  render,
  reset,
  settle,
  setUp,
  state,
  text,
  unmount,
} from './onboardingHarness';
import { FOCUS, IMPORT, KIND, member, plan, said, SUMMARY } from './studioReplies';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(reset);

afterEach(unmount);

const CONTINUE = {
  parts: [
    { type: 'text', text: 'Continue setting up from where you stopped.' },
    { type: 'data-page', data: { path: '/welcome' } },
  ],
};

const IMPORTING = ['BasicsStore', 'Inbox channels', 'Import customers ←'];

const shownHeadings = () =>
  [...document.querySelectorAll('h2')]
    .filter((heading) => !heading.closest('[hidden]'))
    .map((heading) => heading.textContent);

const resumeSaved = async () => {
  state.providers = [AI];
  remember('o1:u1', 2, 'thread-1');
  await render();
};

describe('the AI setup progress', () => {
  it('shows the agent working, then the ready screen once the run ends', async () => {
    const release = holdWatch();

    state.providers = [AI];
    await render();
    await enterSetup();
    await settle();

    expect(text()).toContain('Setting up Acme…');
    expect(button('Enter workspace')).toBeUndefined();

    await release();

    await vi.waitFor(() => expect(text()).toContain('Acme is ready'));
    expect(button('Enter workspace')).toBeDefined();
  });

  it('shows a failed customer refresh with a retry', async () => {
    await resumeSaved();
    await vi.waitFor(() => expect(button('Enter workspace')).toBeDefined(), { timeout: 10_000 });

    state.failing.add('/core/v1/customers');
    await act(() => queryClient.refetchQueries({ queryKey: orpc.customers.list.key() }));

    await vi.waitFor(() => expect(button('Try again')).toBeDefined());

    state.failing.clear();
    await click('Try again');

    await vi.waitFor(() => expect(button('Try again')).toBeUndefined());
  });
});

describe('a setup whose first load fails', () => {
  it('does not claim the workspace is ready', async () => {
    state.failing.add('/core/v1/assistant/threads/thread-1/watch');
    await resumeSaved();

    await vi.waitFor(() => expect(text()).toContain('Setup stopped'), { timeout: 10_000 });
    expect(text()).not.toContain('Acme is ready');
    expect(button('Enter workspace')).toBeUndefined();
  });
});

describe('a setup run that stopped', () => {
  it('says why and continues the same setup from the Continue button', async () => {
    state.runFailure = { reason: 'no_model', detail: 'Model openai/x is not available' };
    await resumeSaved();

    await vi.waitFor(() => expect(text()).toContain('Setup stopped'), { timeout: 10_000 });
    expect(text()).toContain('Model openai/x is not available');
    expect(button('Enter workspace')).toBeUndefined();

    state.runFailure = null;
    await click('Continue');

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(1));
    expect(callsTo('/assistant/send')[0]).toMatchObject({
      threadId: 'thread-1',
      message: CONTINUE,
    });
  });
});

describe('a setup run that ran out of credits', () => {
  it('continues the same setup from the Continue button', async () => {
    state.runFailure = { reason: 'model_error', detail: '402 {"code":"insufficient_credits"}' };
    await resumeSaved();

    await vi.waitFor(() => expect(text()).toContain('Out of AI credits'), { timeout: 10_000 });

    state.runFailure = null;
    await click('Continue');

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(1));
    expect(callsTo('/assistant/send')[0]).toMatchObject({ threadId: 'thread-1' });
  });
});

describe('a saved setup chat that cannot be loaded', () => {
  it('shows the error with a retry that loads it again', async () => {
    state.providers = [AI];
    state.failing.add('/core/v1/assistant/threads/thread-9');
    remember('o1:u1', 2, 'thread-9');
    await render();

    await vi.waitFor(() => expect(button('Try again')).toBeDefined(), { timeout: 10_000 });
    expect(text()).not.toContain('Acme is ready');

    state.failing.clear();
    await click('Try again');

    await vi.waitFor(() => expect(text()).toContain('Acme is ready'));
    expect(callsTo('/assistant/threads/thread-9')).toHaveLength(2);
  });
});

describe("the agent's plan", () => {
  it('shows the latest plan in the rail while the stage asks its current step', async () => {
    state.entries = [
      member(1, 'Start setting up Acme.'),
      said(2, KIND),
      member(3, 'Store'),
      said(4, FOCUS),
      member(5, 'Contacts & leads'),
      said(6, plan('current', 'todo')),
      member(7, 'Email'),
      said(8, IMPORT),
    ];
    await resumeSaved();

    await vi.waitFor(() => expect(planSteps()).toContainEqual(IMPORTING));
    expect(planSteps().flat()).not.toContain('Inbox channels ←');
    expect(shownHeadings()).toEqual(['Your setup', 'Drop your customer list']);
    expect(text()).toContain('Step 2 of 2');
    expect(text()).not.toContain('What kind of business is Acme?');
    expect(text()).not.toContain('What should we set up first?');
  });

  it('keeps an earlier plan in the rail when the latest reply only asks', async () => {
    state.entries = [said(1, IMPORT), member(2, 'Skip'), said(3, KIND)];
    await resumeSaved();

    await vi.waitFor(() => expect(planSteps()).toContainEqual(IMPORTING));
    expect(shownHeadings()).toEqual(['Your setup', 'What kind of business is Acme?']);
  });
});

describe('a finished setup', () => {
  it('shows the summary under the ready heading, and Keep setting up resumes the same setup', async () => {
    state.entries = [member(1, 'Start setting up Acme.'), said(2, SUMMARY)];
    await resumeSaved();

    await vi.waitFor(() => expect(text()).toContain('Acme is ready'), { timeout: 10_000 });
    await vi.waitFor(() => expect(text()).toContain('12 imported'));
    expect(planSteps()).toContainEqual(['BasicsStore', 'Inbox channels', 'Import customers']);
    expect(text()).not.toContain('All set.');

    await click('Keep setting up');

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(1));
    expect(callsTo('/assistant/send')[0]).toMatchObject({
      threadId: 'thread-1',
      message: CONTINUE,
    });
  });
});
