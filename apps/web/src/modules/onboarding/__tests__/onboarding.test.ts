// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  AI,
  answer,
  button,
  callsTo,
  checked,
  click,
  heading,
  assistantPanel,
  composerFocused,
  home,
  phoneWidth,
  starters,
  holdProviders,
  nameInput,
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
  toStart,
  type,
  unmount,
} from './onboardingHarness';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(reset);

afterEach(unmount);

const toTeam = async (who = 'Store') => {
  await toStart(who);
  await answer('Contacts');
  await vi.waitFor(() => expect(heading()).toBe('Invite your team'));
};

describe('a SaaS owner arriving without a password', () => {
  it('lands on the profile screen: one name field, the theme and four steps', async () => {
    await render();

    await vi.waitFor(() => expect(heading()).toBe('Welcome to Acme'));
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(text()).not.toContain('Username');
    expect(nameInput()?.value).toBe('owner');
    expect(document.querySelectorAll('[aria-pressed]')).toHaveLength(3);
    expect(stepLabel()).toBe('Step 1 of 4');
    expect(stepNames()).toEqual(['Profile', 'Business', 'Start', 'Team']);
    expect(button('Skip to workspace')).toBeDefined();
    expect(button('Back')).toBeUndefined();
  });

  it('finishes onboarding at once from Skip to workspace', async () => {
    await render();
    await click('Skip to workspace');

    await vi.waitFor(() => expect(callsTo('/auth/onboarded')).toEqual([undefined]));
    expect(callsTo('/users/u1')).toEqual([]);
  });
});

describe('a self-hosted member without a password', () => {
  it('sets a password first', async () => {
    state.saas = false;
    await render();

    await vi.waitFor(() => expect(text()).toContain('Set your password'));
    expect(document.querySelectorAll('input[type="password"]')).toHaveLength(2);
  });
});

describe('the owner’s four screens', () => {
  it('saves each answer on Continue and enters the workspace', async () => {
    await render();
    await click('Continue');

    await vi.waitFor(() => expect(heading()).toBe('What kind of business is Acme?'));
    expect(stepLabel()).toBe('Step 2 of 4');
    expect(callsTo('/users/u1')).toEqual([{ fullName: 'owner', username: 'owner' }]);

    await pick('Store');
    await settle();
    expect(checked('Store')).toBe(true);
    expect(heading()).toBe('What kind of business is Acme?');
    expect(callsTo('/assistant/memories')).toEqual([]);

    await click('Continue');
    await vi.waitFor(() => expect(heading()).toBe('Where should erxes open first?'));
    expect(callsTo('/assistant/memories')).toEqual([{ key: 'business_profile', content: 'Store' }]);

    await pick('Contacts');
    await settle();
    expect(checked('Contacts')).toBe(true);
    expect(callsTo('/auth/appearance')).toEqual([]);

    await click('Continue');
    await vi.waitFor(() => expect(heading()).toBe('Invite your team'));
    expect(callsTo('/auth/appearance')).toEqual([{ startPage: 'contacts' }]);
    expect(stepLabel()).toBe('Step 4 of 4');

    await click('Enter workspace');

    await vi.waitFor(() => expect(home()).toBe('Home'));
    expect(callsTo('/auth/onboarded')).toEqual([undefined]);
  });

  it('moves on from the profile with Enter, without waiting for the AI providers', async () => {
    holdProviders();
    await render();
    await vi.waitFor(() => expect(nameInput()).not.toBeNull());
    await submit(nameInput());

    await vi.waitFor(() => expect(heading()).toBe('What kind of business is Acme?'));
    expect(callsTo('/assistant/providers')).toEqual([]);
  });

  it('saves a business written under Other once it is typed', async () => {
    await render();
    await click('Continue');
    await pick('Other');

    expect(button('Continue')?.disabled).toBe(true);
    expect(callsTo('/assistant/memories')).toEqual([]);

    await type(document.querySelector('input[placeholder="Write your own"]'), 'Bakery');
    await click('Continue');

    await vi.waitFor(() => expect(heading()).toBe('Where should erxes open first?'));
    expect(callsTo('/assistant/memories')).toEqual([
      { key: 'business_profile', content: 'Bakery' },
    ]);
  });

  it('changes the pick as often as wanted and saves only the last one', async () => {
    await render();
    await click('Continue');
    await pick('Store');
    await answer('Services');

    await vi.waitFor(() => expect(heading()).toBe('Where should erxes open first?'));
    expect(callsTo('/assistant/memories')).toEqual([
      { key: 'business_profile', content: 'Services' },
    ]);
  });

  it('moves on with Enter on the picked card, and not from a card that is not picked', async () => {
    await render();
    await click('Continue');
    await pick('Store');
    await pressEnterOn('Services');
    await settle();
    expect(heading()).toBe('What kind of business is Acme?');

    await pressEnterOn('Store');

    await vi.waitFor(() => expect(heading()).toBe('Where should erxes open first?'));
    expect(callsTo('/assistant/memories')).toEqual([{ key: 'business_profile', content: 'Store' }]);
  });

  it('opens on Home when Home is picked', async () => {
    await render();
    await toStart();
    await answer('Home');

    await vi.waitFor(() => expect(heading()).toBe('Invite your team'));
    expect(callsTo('/auth/appearance')).toEqual([{ startPage: null }]);
  });

  it('goes Back with the earlier answers still picked', async () => {
    await render();
    await vi.waitFor(() => expect(nameInput()).not.toBeNull());
    await type(nameInput(), 'Ada Lovelace');
    await toStart('Services');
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
    await click('Continue');
    await answer('Store');

    await vi.waitFor(() => expect(callsTo('/assistant/memories')).toHaveLength(1));
    await vi.waitFor(() => expect(button('Continue')?.disabled).toBe(false));
    expect(heading()).toBe('What kind of business is Acme?');

    state.failing.clear();
    await click('Continue');

    await vi.waitFor(() => expect(heading()).toBe('Where should erxes open first?'));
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

    await vi.waitFor(() => expect(assistantPanel()?.textContent).toContain('Ask me anything'));
    expect(home()).toBe('Home');
    expect(starters()).toEqual([
      'Set up Acme with me',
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

    await vi.waitFor(() => expect(assistantPanel()?.textContent).toContain('Ask me anything'));
    expect(starters()).toHaveLength(4);
  });

  it('opens the greeting on a phone without raising the keyboard', async () => {
    phoneWidth();
    state.providers = [AI];
    await render();
    await click('Skip to workspace');

    await vi.waitFor(() => expect(assistantPanel()?.textContent).toContain('Ask me anything'));
    await settle();
    expect(composerFocused()).toBe(false);
  });

  it('keeps the assistant closed when no AI is connected', async () => {
    await render();
    await toTeam();
    await click('Enter workspace');

    await vi.waitFor(() => expect(home()).toBe('Home'));
    await vi.waitFor(() => expect(callsTo('/assistant/providers').length).toBeGreaterThan(1));
    await settle();
    expect(assistantPanel()).toBeNull();
  });

  it('enters the workspace with the assistant asked to set it up when AI is connected', async () => {
    state.providers = [AI];
    await render();
    await toTeam();
    await click('Set up with AI');

    await vi.waitFor(() => expect(home()).toBe('Home'));
    expect(text()).not.toContain('Connect AI');
    expect(callsTo('/auth/onboarded')).toEqual([undefined]);
    await vi.waitFor(() =>
      expect(sentToAssistant()).toEqual([
        'Set up Acme with me. Business: Store. erxes opens on: Contacts.',
      ]),
    );
    expect(assistantPanel()?.textContent).not.toContain('Ask me anything');
  });

  it('shows a failed provider lookup with a retry and still enters the workspace', async () => {
    state.failing.add('/core/v1/assistant/providers');
    await render();
    await toTeam();

    await vi.waitFor(() => expect(button('Try again')).toBeDefined());
    await click('Enter workspace');

    await vi.waitFor(() => expect(home()).toBe('Home'));
    await vi.waitFor(() => expect(callsTo('/assistant/providers').length).toBeGreaterThan(1));
    await settle();
    expect(assistantPanel()).toBeNull();
  });
});

describe('saved onboarding progress', () => {
  it('reopens the screen this member reached', async () => {
    remember('o1:u1', 'start');
    await render();

    await vi.waitFor(() => expect(heading()).toBe('Where should erxes open first?'));
    expect(stepLabel()).toBe('Step 3 of 4');
  });

  it('belongs to one member of one organisation', async () => {
    remember('o1:u2', 'last');
    await render();

    await vi.waitFor(() => expect(heading()).toBe('Welcome to Acme'));
  });

  it('starts over once onboarding is finished', async () => {
    remember('o1:u1', 'last');
    await render();
    await click('Enter workspace');

    await vi.waitFor(() => expect(home()).toBe('Home'));
    expect(savedStep('o1:u1')).toBe('profile');
  });
});
