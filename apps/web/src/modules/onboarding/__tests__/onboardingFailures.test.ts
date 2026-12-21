// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  button,
  callsTo,
  click,
  heading,
  holdInvites,
  nameInput,
  remember,
  render,
  reset,
  setUp,
  state,
  text,
  toProfile,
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

describe('when the plan lookup fails', () => {
  it('shows the error with a retry instead of the password form', async () => {
    stubbed.hasPassword = false;
    state.failing.add('/core/v1/plan');

    try {
      await render();

      await vi.waitFor(() => expect(button('Try again')).toBeDefined());
      expect(document.querySelector('input[type="password"]')).toBeNull();

      state.failing.clear();
      await click('Try again');

      await vi.waitFor(() => expect(text()).toContain('Choose your language'));
    } finally {
      stubbed.hasPassword = true;
    }
  });
});

describe('the profile screen', () => {
  it('saves a long name whole and lets the server split it', async () => {
    const long = `Mary Jane ${'a'.repeat(100)}`;

    await render();
    await toProfile();
    await type(nameInput(), long);
    await click('Continue');

    await vi.waitFor(() => expect(heading()).toBe('What kind of business is Acme?'));
    expect(callsTo('/users/u1')).toEqual([{ fullName: long, username: 'owner' }]);
  });

  it('adds only the missing username when the name is unchanged', async () => {
    stubbed.fullName = 'Ada Byron Lovelace';

    try {
      await render();
      await toProfile();
      expect(nameInput()?.value).toBe('Ada Byron Lovelace');
      await click('Continue');

      await vi.waitFor(() => expect(heading()).toBe('What kind of business is Acme?'));
      expect(callsTo('/users/u1')).toEqual([{ username: 'owner' }]);
    } finally {
      stubbed.fullName = null;
    }
  });
});

describe('inviting teammates', () => {
  it('keeps failed and newly typed invite emails, and drops the ones sent', async () => {
    const release = holdInvites();

    state.inviteRefused.add('taken@acme.test');
    remember('o1:u1', 'last');
    await render();

    await vi.waitFor(() => expect(emailInput()).not.toBeNull());
    await type(emailInput(), 'sam@acme.test,');
    await type(emailInput(), 'taken@acme.test,');
    await click('Send invites');
    await vi.waitFor(() => expect(callsTo('/users')).toHaveLength(2));

    await type(emailInput(), 'new@acme.test,');
    await release();

    await vi.waitFor(() => expect(inviteChips()).toEqual(['taken@acme.test', 'new@acme.test']));
    expect(callsTo('/auth/onboarded')).toEqual([]);
  });
});
