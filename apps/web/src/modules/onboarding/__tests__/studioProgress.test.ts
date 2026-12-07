// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { orpc } from '@erxes/core-contract/client';
import {
  AI,
  button,
  callsTo,
  click,
  earlier,
  enterSetup,
  holdWatch,
  made,
  queryClient,
  readinessRows,
  remember,
  render,
  reset,
  settle,
  setUp,
  state,
  text,
  unmount,
} from './onboardingHarness';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(reset);

afterEach(unmount);

const openStudio = async () => {
  state.providers = [AI];
  await render();
  await enterSetup();
};

describe('the AI setup progress', () => {
  it('counts what a reply set up when the reply ended before the chat first loaded', async () => {
    const release = holdWatch();

    await openStudio();
    await settle();

    expect(text()).toContain('Setting up Acme…');

    state.onWatch = () => {
      state.memories = [made('m1', 'business_profile')];
    };

    await release();

    await vi.waitFor(() => expect(readinessRows()).toContain('Business profile saved'), {
      timeout: 3000,
    });
  });

  it('shows a failed refresh with a retry while the last counts stay on screen', async () => {
    state.memories = [made('m1', 'business_profile')];
    await openStudio();
    await vi.waitFor(() => expect(readinessRows()).toContain('Business profile saved'));

    state.failing.add('/core/v1/assistant/memories');
    await act(() => queryClient.refetchQueries({ queryKey: orpc.assistant.memories.key() }));

    await vi.waitFor(() => expect(text()).toContain('Could not load setup progress'));
    expect(readinessRows()).toContain('Business profile saved');

    state.failing.clear();
    await click('Try again');

    await vi.waitFor(() => expect(text()).not.toContain('Could not load setup progress'));
  });
});

describe('the checklist', () => {
  it('ticks only what this setup saved, not what the workspace already had', async () => {
    state.providers = [AI];
    state.memories = [earlier('m1', 'business_profile'), made('m2', 'preferred_language')];
    state.orgSkills = [earlier('s1')];
    state.tags = [earlier('t1')];
    remember('o1:u1', 2, 'thread-1');
    await render();

    await vi.waitFor(() => expect(text()).toContain('Set up Acme'), { timeout: 10_000 });
    await settle();
    expect(readinessRows()).toEqual(['Profile & theme']);
    expect([...document.querySelectorAll('li .sr-only')].map((label) => label.textContent)).toEqual(
      ['Done', 'Not yet', 'Not yet', 'Not yet'],
    );

    state.memories = [made('m1', 'business_profile')];
    state.orgSkills = [made('s2')];
    state.tags = [earlier('t1'), made('t2')];
    await act(() => queryClient.invalidateQueries());

    await vi.waitFor(() =>
      expect(readinessRows()).toEqual([
        'Profile & theme',
        'Business profile saved',
        'Workspace skill saved',
        'Customer tags created1',
      ]),
    );
    expect(text()).toContain('Acme is set up');
  });
});

describe('a setup whose first load fails', () => {
  it('does not claim the workspace is set up', async () => {
    state.providers = [AI];
    state.failing.add('/core/v1/assistant/threads/thread-1/watch');
    remember('o1:u1', 2, 'thread-1');
    await render();

    await vi.waitFor(() => expect(text()).toContain('Setup stopped'), { timeout: 10_000 });
    expect(text()).not.toContain('Acme is set up');
  });
});

describe('a setup run that stopped', () => {
  it('continues the same setup from the Continue button', async () => {
    state.providers = [AI];
    state.runFailure = { reason: 'no_model', detail: 'Model openai/x is not available' };
    remember('o1:u1', 2, 'thread-1');
    await render();

    await vi.waitFor(() => expect(text()).toContain('Setup stopped'), { timeout: 10_000 });
    expect(text()).toContain('Model openai/x is not available');

    state.runFailure = null;
    await click('Continue');

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(1));
    expect(callsTo('/assistant/send')[0]).toMatchObject({
      threadId: 'thread-1',
      message: {
        parts: [
          { type: 'text', text: 'Continue setting up from where you stopped.' },
          { type: 'data-page', data: { path: '/welcome' } },
        ],
      },
    });
  });
});

describe('the channels row', () => {
  it('stays hidden while the only new connection is turned off', async () => {
    state.connections = [{ ...made('c1'), key: 'telegram', status: 'disabled' }];
    await openStudio();
    await vi.waitFor(() => expect(text()).toContain('Set up Acme'), { timeout: 10_000 });
    await settle();

    expect(text()).not.toContain('Channels connected');
  });
});

describe('a channel connected before setup', () => {
  it('is not counted as connected by setup', async () => {
    state.connections = [{ ...earlier('c1'), key: 'telegram', status: 'active' }];
    await openStudio();
    await vi.waitFor(() => expect(text()).toContain('Set up Acme'), { timeout: 10_000 });
    await settle();

    expect(text()).not.toContain('Channels connected');
  });
});

describe('a setup run that ran out of credits', () => {
  it('continues the same setup from the Continue button', async () => {
    state.providers = [AI];
    state.runFailure = { reason: 'model_error', detail: '402 {"code":"insufficient_credits"}' };
    remember('o1:u1', 2, 'thread-1');
    await render();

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
    expect(text()).not.toContain('Set up Acme');

    state.failing.clear();
    await click('Try again');

    await vi.waitFor(() => expect(text()).toContain('Set up Acme'));
    expect(callsTo('/assistant/threads/thread-9')).toHaveLength(2);
  });
});
