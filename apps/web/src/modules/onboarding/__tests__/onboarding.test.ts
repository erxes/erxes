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
  phoneWidth,
  starters,
  holdProviders,
  nameInput,
  panelText,
  pick,
  pressEnterOn,
  remember,
  render,
  reset,
  savedStep,
  sentToAssistant,
  settle,
  setUp,
  state,
  stepLabel,
  stepNames,
  submit,
  text,
  toGoal,
  toProfile,
  type,
  unmount,
  waitForGreeting,
} from './onboardingHarness';
import { stubbed } from './sessionStub';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(reset);

afterEach(() => {
  stubbed.hasPassword = true;
  unmount();
});

const toTeam = async (who = 'Store') => {
  await toGoal(who);
  await answer('Track leads');
  await vi.waitFor(() => expect(heading()).toBe('Invite your team'));
};

describe('a SaaS owner arriving with a password', () => {
  it('picks the language first, then fills a profile of one name field and the theme', async () => {
    await render();

    await vi.waitFor(() => expect(heading()).toBe('Choose your language'));
    expect(nameInput()).toBeNull();
    expect(stepLabel()).toBe('Step 1 of 5');
    expect(stepNames()).toEqual(['Language', 'Profile', 'Business', 'Goal', 'Team']);
    expect(button('Skip to workspace')).toBeDefined();
    expect(button('Back')).toBeUndefined();

    await toProfile();
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(text()).not.toContain('Username');
    expect(nameInput()?.value).toBe('owner');
    expect(document.querySelectorAll('[aria-pressed]')).toHaveLength(3);
    expect(stepLabel()).toBe('Step 2 of 5');
  });

  it('finishes onboarding at once from Skip to workspace', async () => {
    await render();
    await click('Skip to workspace');

    await vi.waitFor(() => expect(callsTo('/auth/onboarded')).toEqual([expectedOnboarded()]));
    expect(callsTo('/users/u1')).toEqual([]);
  });
});

describe('a self-hosted member without a password', () => {
  it('sets a password first', async () => {
    stubbed.hasPassword = false;
    state.saas = false;
    await render();

    await vi.waitFor(() => expect(text()).toContain('Set your password'));
    expect(document.querySelectorAll('input[type="password"]')).toHaveLength(2);
  });
});

describe('the owner’s five screens', () => {
  it('saves each answer on Continue and enters the workspace', async () => {
    await render();
    await toProfile();
    await click('Continue');

    await vi.waitFor(() => expect(heading()).toBe('What kind of business is Acme?'));
    expect(stepLabel()).toBe('Step 3 of 5');
    expect(callsTo('/users/u1')).toEqual([{ fullName: 'owner', username: 'owner' }]);

    await pick('Store');
    await settle();
    expect(checked('Store')).toBe(true);
    expect(heading()).toBe('What kind of business is Acme?');
    expect(callsTo('/assistant/memories')).toEqual([]);

    await click('Continue');
    await vi.waitFor(() => expect(heading()).toBe('What do you want to do first?'));
    expect(callsTo('/assistant/memories')).toEqual([{ key: 'business_profile', content: 'Store' }]);

    await pick('Track leads');
    await settle();
    expect(checked('Track leads')).toBe(true);
    expect(callsTo('/assistant/memories')).toHaveLength(1);

    await click('Continue');
    await vi.waitFor(() => expect(heading()).toBe('Invite your team'));
    expect(callsTo('/assistant/memories')).toEqual([
      { key: 'business_profile', content: 'Store' },
      { key: 'first_goal', content: 'Track leads' },
    ]);
    expect(stepLabel()).toBe('Step 5 of 5');

    await click('Enter workspace');

    await vi.waitFor(() => expect(landed()).toBe('/contacts/leads'));
    expect(callsTo('/auth/onboarded')).toEqual([expectedOnboarded()]);
    expect(callsTo('/auth/appearance')).toEqual([]);
  });

  it('moves on from the profile with Enter, without waiting for the AI providers', async () => {
    holdProviders();
    await render();
    await toProfile();
    await submit(nameInput());

    await vi.waitFor(() => expect(heading()).toBe('What kind of business is Acme?'));
    expect(callsTo('/assistant/providers')).toEqual([]);
  });

  it('saves a business written under Other once it is typed', async () => {
    await render();
    await toProfile();
    await click('Continue');
    await pick('Other');

    expect(button('Continue')).toBeUndefined();
    expect(button('Skip')?.disabled).toBe(false);
    expect(callsTo('/assistant/memories')).toEqual([]);

    await type(document.querySelector('input[placeholder="Write your own"]'), 'Bakery');
    await click('Continue');

    await vi.waitFor(() => expect(heading()).toBe('What do you want to do first?'));
    expect(callsTo('/assistant/memories')).toEqual([
      { key: 'business_profile', content: 'Bakery' },
    ]);
  });

  it('changes the pick as often as wanted and saves only the last one', async () => {
    await render();
    await toProfile();
    await click('Continue');
    await pick('Store');
    await answer('Services');

    await vi.waitFor(() => expect(heading()).toBe('What do you want to do first?'));
    expect(callsTo('/assistant/memories')).toEqual([
      { key: 'business_profile', content: 'Services' },
    ]);
  });

  it('moves on with Enter on the picked card, and not from a card that is not picked', async () => {
    await render();
    await toProfile();
    await click('Continue');
    await pick('Store');
    await pressEnterOn('Services');
    await settle();
    expect(heading()).toBe('What kind of business is Acme?');

    await pressEnterOn('Store');

    await vi.waitFor(() => expect(heading()).toBe('What do you want to do first?'));
    expect(callsTo('/assistant/memories')).toEqual([{ key: 'business_profile', content: 'Store' }]);
  });

  it('goes Back with the earlier answers still picked', async () => {
    await render();
    await toProfile();
    await type(nameInput(), 'Ada Lovelace');
    await click('Continue');
    await answer('Services');
    await vi.waitFor(() => expect(heading()).toBe('What do you want to do first?'));
    await click('Back');

    await vi.waitFor(() => expect(heading()).toBe('What kind of business is Acme?'));
    expect(checked('Services')).toBe(true);

    await click('Back');

    await vi.waitFor(() => expect(heading()).toBe('Welcome to Acme'));
    expect(nameInput()?.value).toBe('Ada Lovelace');
  });

  it('stays on a question whose answer failed to save, and saves it on a retry', async () => {
    state.failing.add('/core/v1/assistant/memories');
    await render();
    await toProfile();
    await click('Continue');
    await answer('Store');

    await vi.waitFor(() => expect(callsTo('/assistant/memories')).toHaveLength(1));
    await vi.waitFor(() => expect(button('Continue')?.disabled).toBe(false));
    expect(heading()).toBe('What kind of business is Acme?');

    state.failing.clear();
    await click('Continue');

    await vi.waitFor(() => expect(heading()).toBe('What do you want to do first?'));
  });
});

describe('the last screen', () => {
  it('offers neither Connect AI nor Set up with AI to a SaaS owner without AI', async () => {
    await render();
    await toTeam();

    await vi.waitFor(() => expect(callsTo('/assistant/providers')).toHaveLength(1));
    await settle();
    expect(text()).toContain('Invite teammates');
    expect(text()).not.toContain('Connect AI');
    expect(button('Set up with AI')).toBeUndefined();
    expect(button('Enter workspace')?.disabled).toBe(false);
  });

  it('opens the assistant to greet an owner who enters with AI connected', async () => {
    state.providers = [AI];
    await render();
    await toTeam();
    await click('Enter workspace');

    await waitForGreeting();
    expect(landed()).toBe('/contacts/leads');
    expect(starters()).toEqual([
      'Track leads',
      'What can you do?',
      'Show me around',
      'Who is on our team?',
    ]);
    await vi.waitFor(() => expect(composerFocused()).toBe(true));
  });

  it('opens the same greeting from Skip to workspace', async () => {
    state.providers = [AI];
    await render();
    await click('Skip to workspace');

    await waitForGreeting();
    expect(landed()).toBe('/');
    expect(starters()).toEqual([
      'Set up Acme with me',
      'What can you do?',
      'Show me around',
      'Who is on our team?',
    ]);
  });

  it('opens the greeting on a phone without raising the keyboard', async () => {
    phoneWidth();
    state.providers = [AI];
    await render();
    await click('Skip to workspace');

    await waitForGreeting();
    await settle();
    expect(composerFocused()).toBe(false);
  });

  it('keeps the assistant closed when no AI is connected', async () => {
    await render();
    await toTeam();
    await click('Enter workspace');

    await vi.waitFor(() => expect(landed()).toBe('/contacts/leads'));
    await vi.waitFor(() => expect(callsTo('/assistant/providers').length).toBeGreaterThan(1));
    await settle();
    expect(assistantPanel()).toBeNull();
    expect(text()).not.toContain('Could not open the assistant');
  });

  it('enters the workspace with the assistant asked to set it up when AI is connected', async () => {
    state.providers = [AI];
    await render();
    await toTeam();
    await click('Set up with AI');

    await vi.waitFor(() => expect(landed()).toBe('/contacts/leads'));
    expect(text()).not.toContain('Connect AI');
    expect(callsTo('/auth/onboarded')).toEqual([expectedOnboarded()]);
    await vi.waitFor(() =>
      expect(sentToAssistant()).toEqual([
        'Set up Acme with me. Business: Store. First: Track leads.',
      ]),
    );
    expect(panelText()).not.toContain('Ask me anything');
  });

  it('shows a failed provider lookup with a retry and still enters the workspace', async () => {
    state.failing.add('/core/v1/assistant/providers');
    await render();
    await toTeam();

    await vi.waitFor(() => expect(button('Try again')).toBeDefined());
    await click('Enter workspace');

    await vi.waitFor(() => expect(landed()).toBe('/contacts/leads'));
    await vi.waitFor(() => expect(text()).toContain('Could not open the assistant'));
    expect(assistantPanel()).toBeNull();
  });
});

describe('saved onboarding progress', () => {
  it('reopens the screen this member reached', async () => {
    remember('o1:u1', 'goal');
    await render();

    await vi.waitFor(() => expect(heading()).toBe('What do you want to do first?'));
    expect(stepLabel()).toBe('Step 4 of 5');
  });

  it('belongs to one member of one organisation', async () => {
    remember('o1:u2', 'last');
    await render();

    await vi.waitFor(() => expect(heading()).toBe('Choose your language'));
  });

  it('starts over once onboarding is finished', async () => {
    remember('o1:u1', 'last');
    await render();
    await click('Enter workspace');

    await vi.waitFor(() => expect(landed()).toBe('/'));
    expect(savedStep('o1:u1')).toBe('language');
  });
});
