// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  AI,
  button,
  callsTo,
  click,
  nameInput,
  FIRST_QUESTION,
  choose,
  earlier,
  made,
  readinessRows,
  remember,
  render,
  reset,
  setUp,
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
    expect(text()).not.toContain(FIRST_QUESTION);

    await click('Continue');

    await vi.waitFor(() => expect(text()).toContain(FIRST_QUESTION), { timeout: 10_000 });
    expect(state.calls.some((call) => JSON.stringify(call).includes('thread-x'))).toBe(false);
  });

  it('resumes the step this member reached', async () => {
    state.providers = [AI];
    remember('o1:u1', 2);
    await render();

    await vi.waitFor(() => expect(text()).toContain(FIRST_QUESTION), { timeout: 10_000 });
  });
});

describe('with an AI provider', () => {
  it('asks three questions with no chat box, sends the answers once from /welcome, and the checklist follows live counts', async () => {
    state.providers = [AI];
    state.memories = [made('m1', 'business_profile'), earlier('m2', 'preferred_language')];
    state.tags = [made('t1'), made('t2'), earlier('t3')];
    state.orgSkills = [earlier('s1')];
    await render();

    await vi.waitFor(() => expect(text()).toContain('Setup'));
    await click('Continue');

    await vi.waitFor(() => expect(text()).toContain(FIRST_QUESTION), { timeout: 10_000 });
    expect(document.querySelector('textarea')).toBeNull();
    expect(button('Continue')?.disabled).toBe(true);

    await choose('Sales & CRM');
    await choose('2–10');
    await click('Continue');
    await choose('Nowhere yet');
    await click('Continue');
    await choose('Email');
    await click('Set up my workspace');

    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(1));
    expect(callsTo('/assistant/send')[0]).toMatchObject({
      message: {
        parts: [
          {
            type: 'text',
            text: [
              'Set up Acme from my onboarding answers:',
              '- We do Sales & CRM: Leads, deals & follow-ups.',
              '- Team size: 2–10.',
              '- We have no customers yet.',
              '- Customers reach us by Email. Show a Connect card for each one that can connect here.',
            ].join('\n'),
          },
          { type: 'data-page', data: { path: '/welcome' } },
        ],
      },
    });

    await vi.waitFor(() =>
      expect(readinessRows()).toEqual([
        'Profile & theme',
        'Business profile saved',
        'Customer tags created2',
      ]),
    );
    expect(document.querySelector('textarea')).toBeNull();
    expect(document.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('true');
  });
});
