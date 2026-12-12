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
  holdMemory,
  landed,
  newChat,
  panelText,
  pick,
  remember,
  render,
  reset,
  sentToAssistant,
  setUp,
  starters,
  state,
  text,
  toGoal,
  unmount,
  waitForGreeting,
} from './onboardingHarness';
import { stubbed } from './sessionStub';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(reset);

afterEach(() => {
  stubbed.denied = [];
  stubbed.role = 'owner';
  unmount();
});

const atGoal = async () => {
  remember('o1:u1', 'goal');
  await render();
  await vi.waitFor(() => expect(heading()).toBe('What do you want to do first?'));
};

const offered = () =>
  [...document.querySelectorAll('[role="radio"] .font-medium')].map((name) => name.textContent);

describe('the goals offered', () => {
  it('skips the goal without a pick and saves nothing', async () => {
    await atGoal();
    expect(button('Continue')).toBeUndefined();

    await click('Skip');

    await vi.waitFor(() => expect(heading()).toBe('Invite your team'));
    expect(callsTo('/assistant/memories')).toEqual([]);
  });

  it('turns Skip into Continue once a goal is picked', async () => {
    await atGoal();
    await pick('Add products');

    await vi.waitFor(() => expect(button('Continue')?.disabled).toBe(false));
    expect(button('Skip')).toBeUndefined();
  });

  it('leaves out what the member may not do, and always offers to look around', async () => {
    stubbed.role = 'member';
    stubbed.denied = [
      'assistant.chat',
      'contacts.import',
      'products.manage',
      'broadcasts.manage',
      'automations.manage',
    ];
    await atGoal();
    expect(offered()).toEqual(['Track leads', 'Look around first']);

    unmount();
    stubbed.denied.push('contacts.view');
    await atGoal();
    expect(offered()).toEqual(['Look around first']);
  });

  it.each([
    ['Import customers', 'contacts.view'],
    ['Import customers', 'contacts.import'],
    ['Message customers', 'broadcasts.view'],
    ['Message customers', 'broadcasts.manage'],
    ['Automate routine work', 'automations.view'],
    ['Automate routine work', 'automations.manage'],
  ])('leaves out %s without %s', async (goal, missing) => {
    stubbed.role = 'member';
    stubbed.denied = [missing];
    await atGoal();

    expect(offered()).not.toContain(goal);
    expect(offered()).toContain('Add products');
  });

  it.each([
    ['Import customers', '/contacts/customers'],
    ['Track leads', '/contacts/leads'],
    ['Add products', '/products'],
    ['Message customers', '/broadcasts'],
    ['Automate routine work', '/automations'],
    ['Look around first', '/'],
  ])('%s lands on %s', async (goal, path) => {
    await atGoal();
    await answer(goal);
    await click('Enter workspace');

    await vi.waitFor(() => expect(landed()).toBe(path));
    expect(callsTo('/auth/appearance')).toEqual([]);
  });

  it('lands a member without the assistant on their goal too, saving no memory', async () => {
    stubbed.role = 'member';
    stubbed.denied = ['assistant.chat'];
    await atGoal();
    await answer('Import customers');
    await click('Enter workspace');

    await vi.waitFor(() => expect(landed()).toBe('/contacts/customers'));
    expect(callsTo('/assistant/memories')).toEqual([]);
  });
});

describe('the goal picked', () => {
  it('is saved for the assistant, and the new one when it is changed', async () => {
    await atGoal();
    await answer('Add products');
    await vi.waitFor(() => expect(heading()).toBe('Invite your team'));
    await click('Back');
    await vi.waitFor(() => expect(heading()).toBe('What do you want to do first?'));
    expect(checked('Add products')).toBe(true);
    await answer('Look around first');

    await vi.waitFor(() =>
      expect(callsTo('/assistant/memories')).toEqual([
        { key: 'first_goal', content: 'Add products' },
        { key: 'first_goal', content: 'Look around first' },
      ]),
    );
  });

  it('stays on the question when it fails to save', async () => {
    state.failing.add('/core/v1/assistant/memories');
    await atGoal();
    await answer('Add products');

    await vi.waitFor(() => expect(text()).toContain('Could not save your answer'));
    expect(heading()).toBe('What do you want to do first?');
  });

  it('stays picked over a reload and is forgotten once onboarding is finished', async () => {
    await atGoal();
    await answer('Add products');
    await vi.waitFor(() => expect(heading()).toBe('Invite your team'));
    unmount();
    await atGoal();
    expect(checked('Add products')).toBe(true);

    await click('Skip to workspace');
    await vi.waitFor(() => expect(landed()).toBe('/products'));
    unmount();
    await atGoal();
    expect(checked('Add products')).toBe(false);
  });
});

describe('a goal tapped without Continue', () => {
  it('shows in the preview, while Skip keeps the goal that was saved', async () => {
    state.providers = [AI];
    await atGoal();
    await answer('Import customers');
    await vi.waitFor(() => expect(heading()).toBe('Invite your team'));
    await click('Back');
    await vi.waitFor(() => expect(heading()).toBe('What do you want to do first?'));
    await pick('Add products');
    await vi.waitFor(() => expect(checked('Add products')).toBe(true));
    expect(document.querySelector('aside')?.textContent).toContain('Add products');

    await click('Skip to workspace');
    await waitForGreeting();

    expect(landed()).toBe('/contacts/customers');
    expect(starters()[0]).toBe('Import customers');
    expect(callsTo('/assistant/memories')).toEqual([
      { key: 'first_goal', content: 'Import customers' },
    ]);
  });

  it('is not where Skip lands when no goal was saved', async () => {
    await atGoal();
    await pick('Add products');
    await vi.waitFor(() => expect(checked('Add products')).toBe(true));
    await click('Skip to workspace');

    await vi.waitFor(() => expect(landed()).toBe('/'));
  });

  it('is not where Skip lands when it failed to save', async () => {
    state.failing.add('/core/v1/assistant/memories');
    await atGoal();
    await answer('Add products');
    await vi.waitFor(() => expect(text()).toContain('Could not save your answer'));
    await click('Skip to workspace');

    await vi.waitFor(() => expect(landed()).toBe('/'));
  });
});

describe('while the goal saves', () => {
  it('holds Skip until the goal is saved, even after Back', async () => {
    const release = holdMemory();

    await atGoal();
    await answer('Add products');
    await vi.waitFor(() => expect(button('Skip to workspace')?.disabled).toBe(true));
    await click('Back');
    await vi.waitFor(() => expect(heading()).toBe('What kind of business is Acme?'));
    expect(button('Skip to workspace')?.disabled).toBe(true);

    await release();
    await vi.waitFor(() => expect(button('Skip to workspace')?.disabled).toBe(false));
    expect(heading()).toBe('What kind of business is Acme?');
    await click('Skip to workspace');

    await vi.waitFor(() => expect(landed()).toBe('/products'));
  });
});

describe('the assistant’s greeting', () => {
  beforeEach(() => {
    state.providers = [AI];
  });

  it('leads with the goal and sends it as a request for help', async () => {
    await atGoal();
    await answer('Import customers');
    await click('Enter workspace');
    await waitForGreeting();
    expect(starters()).toEqual([
      'Import customers',
      'What can you do?',
      'Show me around',
      'Who is on our team?',
    ]);

    await click('Import customers');
    await vi.waitFor(() =>
      expect(sentToAssistant()).toEqual(['I want to start with: Import customers. Help me do it.']),
    );
  });

  it('offers to set the workspace up to an owner who looks around first', async () => {
    await atGoal();
    await answer('Look around first');
    await click('Enter workspace');

    await waitForGreeting();
    expect(starters()[0]).toBe('Set up Acme with me');
  });

  it('is gone from the next chat', async () => {
    await atGoal();
    await answer('Import customers');
    await click('Enter workspace');
    await waitForGreeting();
    await newChat();

    expect(starters()).not.toContain('Import customers');
    expect(panelText()).toContain('How can I help?');
  });
});

describe('Set up with AI', () => {
  it('leaves looking around out of the request', async () => {
    state.providers = [AI];
    await render();
    await toGoal();
    await answer('Look around first');
    await click('Set up with AI');

    await vi.waitFor(() =>
      expect(sentToAssistant()).toEqual(['Set up Acme with me. Business: Store.']),
    );
  });
});
