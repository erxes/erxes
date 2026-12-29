// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  AI,
  answer,
  button,
  callsTo,
  checked,
  click,
  expectedOnboarded,
  heading,
  assistantPanel,
  composerFocused,
  landed,
  starters,
  pick,
  remember,
  render,
  reset,
  settle,
  setUp,
  state,
  stepLabel,
  stepNames,
  text,
  toProfile,
  unmount,
  waitForGreeting,
  writesTo,
} from './onboardingHarness';
import { stubbed } from './sessionStub';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(() => {
  reset();
  stubbed.role = 'member';
  stubbed.hasPassword = false;
});

afterEach(() => {
  stubbed.role = 'owner';
  stubbed.hasPassword = true;
  stubbed.denied = [];
  unmount();
});

describe('an invited member who may chat with the assistant', () => {
  it('answers their role, first goal and updates, then enters the workspace', async () => {
    state.providers = [AI];
    await render();

    await vi.waitFor(() => expect(heading()).toBe('Choose your language'));
    expect(stepLabel()).toBe('Step 1 of 5');
    expect(stepNames()).toEqual(['Language', 'Profile', 'Role', 'Goal', 'Updates']);
    await toProfile();
    await click('Continue');

    await vi.waitFor(() => expect(heading()).toBe('What is your role?'));
    await answer('Sales');
    await vi.waitFor(() => expect(heading()).toBe('What do you want to do first?'));
    expect(callsTo('/assistant/memories')).toEqual([{ key: 'member_profile', content: 'Sales' }]);

    await answer('Track leads');
    await vi.waitFor(() => expect(heading()).toBe('Where should updates reach you?'));
    expect(callsTo('/assistant/memories')).toEqual([
      { key: 'member_profile', content: 'Sales' },
      { key: 'first_goal', content: 'Track leads' },
    ]);
    expect(text()).not.toContain('Invite teammates');
    expect(text()).not.toContain('Connect AI');
    expect(button('Set up with AI')).toBeUndefined();
    await vi.waitFor(() => expect(checked('Inbox and email')).toBe(true));

    await pick('Inbox only');
    await vi.waitFor(() => expect(writesTo('/notifications/settings')).toEqual([{ email: false }]));
    expect(checked('Inbox only')).toBe(true);
    expect(callsTo('/auth/onboarded')).toEqual([]);

    await click('Enter workspace');

    await vi.waitFor(() => expect(landed()).toBe('/contacts/leads'));
    expect(callsTo('/auth/onboarded')).toEqual([expectedOnboarded()]);
    expect(callsTo('/auth/appearance')).toEqual([]);
    await waitForGreeting();
    expect(starters()).toEqual([
      'Track leads',
      'What can you do?',
      'Show me around',
      'Who is on our team?',
    ]);
    await vi.waitFor(() => expect(composerFocused()).toBe(true));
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
  it('skips the role question in four steps and never saves a memory', async () => {
    stubbed.denied = ['assistant.chat'];
    state.providers = [AI];
    await render();

    await vi.waitFor(() => expect(stepLabel()).toBe('Step 1 of 4'));
    expect(stepNames()).toEqual(['Language', 'Profile', 'Goal', 'Updates']);
    await toProfile();
    await click('Continue');

    await vi.waitFor(() => expect(heading()).toBe('What do you want to do first?'));
    expect(stepLabel()).toBe('Step 3 of 4');

    await click('Back');
    await vi.waitFor(() => expect(heading()).toBe('Welcome to Acme'));
    await click('Continue');

    await answer('Track leads');
    await vi.waitFor(() => expect(heading()).toBe('Where should updates reach you?'));
    expect(stepLabel()).toBe('Step 4 of 4');

    await click('Enter workspace');

    await vi.waitFor(() => expect(landed()).toBe('/contacts/leads'));
    expect(callsTo('/assistant/memories')).toEqual([]);
    await settle();
    expect(assistantPanel()).toBeNull();
    expect(callsTo('/assistant/providers')).toEqual([]);
  });

  it('starts from the profile when the saved screen is the role question', async () => {
    stubbed.denied = ['assistant.chat'];
    remember('o1:u1', 'who');
    await render();

    await vi.waitFor(() => expect(heading()).toBe('Welcome to Acme'));
    expect(text()).not.toContain('What is your role?');
  });
});
