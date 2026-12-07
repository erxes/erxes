// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  AI,
  button,
  callsTo,
  click,
  nameInput,
  earlier,
  enterSetup,
  made,
  readinessRows,
  remember,
  render,
  replyInput,
  reset,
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

  it('finishes onboarding at once from Skip to workspace, without example data', async () => {
    await render();
    await click('Skip to workspace');

    await vi.waitFor(
      () => expect(callsTo('/auth/onboarded')).toEqual([{ exampleData: false, language: 'en' }]),
      { timeout: 500 },
    );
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

    await vi.waitFor(() => expect(text()).toContain('Add starter example data'));
    expect(text()).toContain('Invite teammates');
    expect(text()).not.toContain('Setup');

    await click('Open workspace');

    await vi.waitFor(() =>
      expect(callsTo('/auth/onboarded')).toEqual([{ exampleData: true, language: 'en' }]),
    );
    expect(callsTo('/users/u1')).toEqual([{ fullName: 'owner', username: 'owner' }]);
  });
});

describe('saved onboarding progress', () => {
  it('belongs to one member of one organisation', async () => {
    state.providers = [AI];
    remember('o1:u2', 2, 'thread-x');
    await render();

    await vi.waitFor(() => expect(button('Continue')).toBeDefined());
    expect(replyInput()).toBeNull();

    await enterSetup();

    expect(callsTo('/assistant/send')[0]).not.toHaveProperty('threadId');
    expect(state.calls.some((call) => JSON.stringify(call).includes('thread-x'))).toBe(false);
  });

  it('resumes the step this member reached', async () => {
    state.providers = [AI];
    remember('o1:u1', 2);
    await render();

    await vi.waitFor(() => expect(replyInput()).not.toBeNull(), { timeout: 10_000 });
  });
});

describe('with an AI provider', () => {
  it('starts the agent once from /welcome, and the checklist follows live counts', async () => {
    state.providers = [AI];
    state.memories = [made('m1', 'business_profile'), earlier('m2', 'preferred_language')];
    state.tags = [made('t1'), made('t2'), earlier('t3')];
    state.orgSkills = [earlier('s1')];
    await render();

    await vi.waitFor(() => expect(text()).toContain('Setup'));
    await enterSetup();

    expect(callsTo('/assistant/send')[0]).toMatchObject(STARTED);

    await vi.waitFor(() =>
      expect(readinessRows()).toEqual([
        'Profile & theme',
        'Business profile saved',
        'Customer tags created2',
      ]),
    );
    expect(text()).toContain('Set up Acme');
    expect(callsTo('/assistant/send')).toHaveLength(1);
    expect(document.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('true');
  });
});
