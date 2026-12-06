// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  AI,
  button,
  callsTo,
  click,
  holdInvites,
  earlier,
  holdProviders,
  made,
  nameInput,
  FIRST_QUESTION,
  setUpWorkspace,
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
import { stubbed } from './sessionStub';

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

  it('waits for the example records, not for other customers arriving', async () => {
    let imported = 0;

    state.examplesAfter = 2;
    state.onCustomers = () => {
      imported += 1;
      state.customers = [...state.customers, earlier(`imported-${imported}`)];
    };

    await render();
    await click('Open workspace');

    await vi.waitFor(() => expect(text()).toBe('Home'), { timeout: 6000 });
    expect(callsTo('/customers')).toHaveLength(3);
  });

  it('opens the workspace when the example data deadline passes mid-check', async () => {
    state.examplesAfter = null;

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
    await vi.waitFor(() => expect(text()).toContain(FIRST_QUESTION), { timeout: 10_000 });
    await setUpWorkspace();

    await vi.waitFor(() => expect(text()).toContain('Could not load setup progress'), {
      timeout: 10_000,
    });

    state.failing.clear();
    state.memories = [made('m1', 'business_profile')];
    await click('Try again');

    await vi.waitFor(() => expect(text()).not.toContain('Could not load setup progress'));
    expect(readinessRows()).toEqual(['Profile & theme', 'Business profile saved']);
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

  it('saves a long name whole and lets the server split it', async () => {
    const long = `Mary Jane ${'a'.repeat(100)}`;

    await render();
    await vi.waitFor(() => expect(nameInput()).not.toBeNull());
    await type(nameInput(), long);
    await click('Open workspace');

    await vi.waitFor(() => expect(callsTo('/auth/onboarded')).toHaveLength(1));
    expect(callsTo('/users/u1')).toEqual([{ fullName: long, username: 'owner' }]);
  });

  it('adds only the missing username when the name is unchanged', async () => {
    stubbed.fullName = 'Ada Byron Lovelace';

    try {
      await render();
      await vi.waitFor(() => expect(nameInput()?.value).toBe('Ada Byron Lovelace'));
      await click('Open workspace');

      await vi.waitFor(() => expect(callsTo('/auth/onboarded')).toHaveLength(1));
      expect(callsTo('/users/u1')).toEqual([{ username: 'owner' }]);
    } finally {
      stubbed.fullName = null;
    }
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

describe('the AI setup run', () => {
  it('sends the same answers again from Try again when the first send failed', async () => {
    state.providers = [AI];
    state.sendFailures = 1;
    await render();
    await click('Continue');

    await vi.waitFor(() => expect(text()).toContain(FIRST_QUESTION), { timeout: 10_000 });
    await setUpWorkspace();
    await vi.waitFor(() => expect(text()).toContain('Setup stopped'));

    await click('Try again');

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(2));
    expect(callsTo('/assistant/send')[1]).toEqual(callsTo('/assistant/send')[0]);
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('goes back to the answers when the first send failed', async () => {
    state.providers = [AI];
    state.sendFailures = 1;
    await render();
    await click('Continue');

    await vi.waitFor(() => expect(text()).toContain(FIRST_QUESTION), { timeout: 10_000 });
    await setUpWorkspace();
    await vi.waitFor(() => expect(text()).toContain('Setup stopped'));

    await click('Edit answers');

    await vi.waitFor(() => expect(text()).toContain(FIRST_QUESTION));
    expect(document.querySelector('[role="radio"][aria-checked="true"]')?.textContent).toMatch(
      /^Sales & CRM/,
    );
  });
});
