// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  AI,
  button,
  callsTo,
  click,
  enterSetup,
  nameInput,
  planSteps,
  remember,
  render,
  reset,
  setupOpened,
  setUp,
  STARTED,
  state,
  text,
  unmount,
} from './onboardingHarness';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(reset);

afterEach(unmount);

describe('a SaaS owner arriving without a password', () => {
  it('lands on Essentials with one name field, no password, avatar URL or username walls', async () => {
    await render();

    await vi.waitFor(() => expect(text()).toContain('Welcome to Acme'));
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(document.querySelector('input[placeholder="https://"]')).toBeNull();
    expect(text()).not.toContain('Username');
    expect(text()).not.toContain('Last name');
    expect(nameInput()?.value).toBe('owner');
    expect(document.querySelectorAll('[aria-pressed]')).toHaveLength(3);
    expect(button('Skip to workspace')).toBeDefined();
  });

  it('finishes onboarding at once from Skip to workspace', async () => {
    await render();
    await click('Skip to workspace');

    await vi.waitFor(() => expect(callsTo('/auth/onboarded')).toEqual([undefined]), {
      timeout: 500,
    });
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

describe('without an AI provider', () => {
  it('opens the workspace from Essentials with a one-word name saved without a last name', async () => {
    await render();

    await vi.waitFor(() => expect(text()).toContain('Invite teammates'));
    expect(text()).not.toContain('Setup');

    await click('Open workspace');

    await vi.waitFor(() => expect(callsTo('/auth/onboarded')).toEqual([undefined]));
    expect(callsTo('/users/u1')).toEqual([{ fullName: 'owner', username: 'owner' }]);
  });
});

describe('saved onboarding progress', () => {
  it('belongs to one member of one organisation', async () => {
    state.providers = [AI];
    remember('o1:u2', 2, 'thread-x');
    await render();

    await vi.waitFor(() => expect(button('Continue')).toBeDefined());
    expect(nameInput()).not.toBeNull();
    expect(planSteps()).toEqual([]);

    await enterSetup();

    expect(callsTo('/assistant/send')[0]).not.toHaveProperty('threadId');
    expect(state.calls.some((call) => JSON.stringify(call).includes('thread-x'))).toBe(false);
  });

  it('resumes the step this member reached', async () => {
    state.providers = [AI];
    remember('o1:u1', 2);
    await render();

    await setupOpened();
    expect(nameInput()).toBeNull();
  });
});

const readyToEnter = async () => {
  state.providers = [AI];
  await render();
  await enterSetup();
  await vi.waitFor(() => expect(text()).toContain('Acme is ready'), { timeout: 10_000 });
};

describe('with an AI provider', () => {
  it('starts the agent once from /welcome and lands on the ready screen', async () => {
    await readyToEnter();

    expect(callsTo('/assistant/send')).toEqual([expect.objectContaining(STARTED)]);
    expect(button('Enter workspace')).toBeDefined();
    expect(button('Keep setting up')).toBeDefined();
  });

  it('enters the workspace from the ready screen', async () => {
    await readyToEnter();
    await click('Enter workspace');

    await vi.waitFor(() => expect(text()).toBe('Home'), { timeout: 6000 });
    expect(callsTo('/auth/onboarded')).toEqual([undefined]);
  });

  it('finishes from Skip to workspace during setup', async () => {
    await readyToEnter();
    await click('Skip to workspace');

    await vi.waitFor(() => expect(callsTo('/auth/onboarded')).toEqual([undefined]));
  });
});
