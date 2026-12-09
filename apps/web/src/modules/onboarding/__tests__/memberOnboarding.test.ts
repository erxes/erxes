// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  AI,
  button,
  callsTo,
  checked,
  click,
  heading,
  pick,
  remember,
  render,
  reset,
  setUp,
  state,
  stepLabel,
  text,
  unmount,
  writesTo,
} from './onboardingHarness';
import { stubbed } from './sessionStub';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(() => {
  reset();
  stubbed.role = 'member';
});

afterEach(() => {
  stubbed.role = 'owner';
  stubbed.denied = [];
  unmount();
});

describe('an invited member who may chat with the assistant', () => {
  it('answers their role, start page and updates, then enters the workspace', async () => {
    state.providers = [AI];
    await render();

    await vi.waitFor(() => expect(heading()).toBe('Welcome to Acme'));
    expect(stepLabel()).toBe('Step 1 of 4');
    await click('Continue');

    await vi.waitFor(() => expect(heading()).toBe('What is your role?'));
    await pick('Sales');
    await vi.waitFor(() => expect(heading()).toBe('Where should erxes open first?'));
    expect(callsTo('/assistant/memories')).toEqual([{ key: 'member_profile', content: 'Sales' }]);

    await pick('Contacts');
    await vi.waitFor(() => expect(heading()).toBe('Where should updates reach you?'));
    expect(callsTo('/auth/appearance')).toEqual([{ startPage: 'contacts' }]);
    expect(text()).not.toContain('Invite teammates');
    expect(text()).not.toContain('Connect AI');
    expect(button('Set up with AI')).toBeUndefined();
    await vi.waitFor(() => expect(checked('Inbox and email')).toBe(true));

    await pick('Inbox only');
    await vi.waitFor(() => expect(writesTo('/notifications/settings')).toEqual([{ email: false }]));
    expect(checked('Inbox only')).toBe(true);
    expect(callsTo('/auth/onboarded')).toEqual([]);

    await click('Enter workspace');

    await vi.waitFor(() => expect(text()).toBe('Home'));
    expect(callsTo('/auth/onboarded')).toEqual([undefined]);
  });

  it('keeps the saved choice when an updates change fails', async () => {
    state.failing.add('/core/v1/notifications/settings');
    remember('o1:u1', 'last');
    await render();

    await vi.waitFor(() => expect(button('Try again')).toBeDefined());

    state.failing.clear();
    await click('Try again');
    await vi.waitFor(() => expect(checked('Inbox and email')).toBe(true));

    state.failing.add('/core/v1/notifications/settings');
    await pick('Inbox only');

    await vi.waitFor(() => expect(checked('Inbox and email')).toBe(true));
    expect(state.emailUpdates).toBe(true);
  });
});

describe('an invited member without the assistant', () => {
  it('skips the role question in three steps and never saves a memory', async () => {
    stubbed.denied = ['assistant.chat'];
    await render();

    await vi.waitFor(() => expect(stepLabel()).toBe('Step 1 of 3'));
    await click('Continue');

    await vi.waitFor(() => expect(heading()).toBe('Where should erxes open first?'));
    expect(stepLabel()).toBe('Step 2 of 3');

    await click('Back');
    await vi.waitFor(() => expect(heading()).toBe('Welcome to Acme'));
    await click('Continue');

    await pick('Contacts');
    await vi.waitFor(() => expect(heading()).toBe('Where should updates reach you?'));
    expect(stepLabel()).toBe('Step 3 of 3');

    await click('Enter workspace');

    await vi.waitFor(() => expect(text()).toBe('Home'));
    expect(callsTo('/assistant/memories')).toEqual([]);
  });

  it('starts from the profile when the saved screen is the role question', async () => {
    stubbed.denied = ['assistant.chat'];
    remember('o1:u1', 'who');
    await render();

    await vi.waitFor(() => expect(heading()).toBe('Welcome to Acme'));
    expect(text()).not.toContain('What is your role?');
  });
});
