// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  AI,
  button,
  callsTo,
  click,
  composer,
  holdInvites,
  holdProviders,
  nameInput,
  pickSales,
  readinessRows,
  render,
  reset,
  settle,
  setUp,
  state,
  submit,
  text,
  type,
  unmount,
} from './onboardingHarness';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(reset);

afterEach(unmount);

const inviteChips = () =>
  [...document.querySelectorAll('button[aria-label^="Remove "]')].map((element) =>
    element.getAttribute('aria-label')?.replace('Remove ', ''),
  );

const emailInput = () => document.querySelector('input[inputmode="email"]');

describe('when a lookup fails', () => {
  it('shows the plan error with a retry instead of the password form', async () => {
    state.failing.add('/core/v1/plan');
    await render();

    await vi.waitFor(() => expect(button('Try again')).toBeDefined());
    expect(document.querySelector('input[type="password"]')).toBeNull();

    state.failing.clear();
    await click('Try again');

    await vi.waitFor(() => expect(text()).toContain('Welcome to Acme'));
  });

  it('shows the AI provider error with a retry instead of skipping AI setup', async () => {
    state.failing.add('/core/v1/assistant/providers');
    await render();

    await vi.waitFor(() => expect(button('Try again')).toBeDefined());
    expect(button('Open workspace')).toBeUndefined();

    state.failing.clear();
    state.providers = [AI];
    await click('Try again');

    await vi.waitFor(() => expect(button('Continue')).toBeDefined());
  });

  it('keeps the typed name through an AI provider error and its retry', async () => {
    const release = holdProviders();

    await render();
    await vi.waitFor(() => expect(nameInput()).not.toBeNull());
    await type(nameInput(), 'Ada Lovelace');

    state.failing.add('/core/v1/assistant/providers');
    await release();
    await vi.waitFor(() => expect(button('Try again')).toBeDefined());

    state.failing.clear();
    state.providers = [AI];
    await click('Try again');

    await vi.waitFor(() => expect(button('Continue')).toBeDefined());
    expect(nameInput()?.value).toBe('Ada Lovelace');
  });

  it('opens the workspace when the example data deadline passes mid-check', async () => {
    const start = Date.now();
    const clock = [start, start + 5999];
    const timeout = AbortSignal.timeout.bind(AbortSignal);

    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      if (ms < 0) throw new RangeError(`negative timeout ${ms}`);

      return timeout(ms);
    });
    vi.spyOn(Date, 'now').mockImplementation(() =>
      callsTo('/auth/onboarded').length > 0 ? (clock.shift() ?? start + 6001) : start,
    );

    await render();
    await click('Open workspace');

    await vi.waitFor(() => expect(text()).toBe('Home'));
    expect(callsTo('/customers')).toHaveLength(1);
  });

  it('shows a readiness error with a retry instead of a zero count', async () => {
    state.providers = [AI];
    state.failing.add('/core/v1/assistant/memories');
    await render();
    await click('Continue');

    await vi.waitFor(() => expect(text()).toContain('Could not load setup progress'), {
      timeout: 10_000,
    });

    state.failing.clear();
    state.memories = [{ id: 'm1' }];
    await click('Try again');

    await vi.waitFor(() => expect(text()).not.toContain('Could not load setup progress'));
    expect(readinessRows()).toEqual(['Profile & theme', 'Business context in memory1']);
  });
});

describe('Essentials', () => {
  it('does not submit on Enter while the AI provider lookup is pending', async () => {
    state.providersHang = true;
    await render();

    await vi.waitFor(() => expect(nameInput()).not.toBeNull());
    await submit(nameInput());
    await settle();

    expect(callsTo('/users/u1')).toEqual([]);
    expect(callsTo('/auth/onboarded')).toEqual([]);
  });

  it('blocks a name part over 100 characters with an inline message', async () => {
    await render();

    await vi.waitFor(() => expect(nameInput()).not.toBeNull());
    await type(nameInput(), `${'a'.repeat(101)} Smith`);

    expect(text()).toContain('First and last name: 100 characters each at most');

    await click('Open workspace');
    await settle();

    expect(callsTo('/users/u1')).toEqual([]);
    expect(callsTo('/auth/onboarded')).toEqual([]);
  });

  it('keeps failed and newly typed invite emails, and drops the ones sent', async () => {
    const release = holdInvites();

    state.inviteRefused.add('taken@acme.test');
    await render();

    await vi.waitFor(() => expect(emailInput()).not.toBeNull());
    await type(emailInput(), 'sam@acme.test,');
    await type(emailInput(), 'taken@acme.test,');
    await click('Send invites');
    await vi.waitFor(() => expect(callsTo('/users')).toHaveLength(2));

    await type(emailInput(), 'new@acme.test,');
    await release();

    await vi.waitFor(() => expect(inviteChips()).toEqual(['taken@acme.test', 'new@acme.test']));
  });
});

describe('the AI setup chat', () => {
  it('still sends the typed message from /welcome when the first message failed', async () => {
    state.providers = [AI];
    state.sendFailures = 1;
    await render();
    await click('Continue');

    await vi.waitFor(() => expect(text()).toContain('Tell me about Acme'), { timeout: 10_000 });
    await pickSales();
    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(1));

    await vi.waitFor(() => expect(composer()?.disabled).toBe(false));
    await type(composer(), 'We sell running shoes');
    await submit(composer());

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(2));

    expect(callsTo('/assistant/send')[1]).toMatchObject({
      message: {
        parts: [
          { type: 'text', text: 'We sell running shoes' },
          { type: 'data-page', data: { path: '/welcome' } },
        ],
      },
    });
  });
});
