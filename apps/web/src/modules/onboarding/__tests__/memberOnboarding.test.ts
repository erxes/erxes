// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  AI,
  button,
  callsTo,
  click,
  enterSetup,
  nameInput,
  render,
  reset,
  setUp,
  state,
  text,
  unmount,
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
  unmount();
});

describe('an invited member with AI connected', () => {
  it('fills in Essentials, then starts their own personal setup', async () => {
    state.providers = [AI];
    await render();

    await vi.waitFor(() => expect(text()).toContain('Welcome to Acme'));
    expect(nameInput()).not.toBeNull();
    expect(text()).not.toContain('Invite teammates');

    await enterSetup('Sales');

    expect(callsTo('/assistant/send')).toMatchObject([
      {
        purpose: 'member-welcome',
        message: {
          parts: [
            {
              type: 'text',
              text: 'Start my personal setup in Acme. My role: Sales. Focus first: Contacts.',
            },
            { type: 'data-page', data: { path: '/welcome' } },
          ],
        },
      },
    ]);
  });

  it('ends on a ready screen that enters the workspace', async () => {
    state.providers = [AI];
    await render();
    await enterSetup('Sales');

    await vi.waitFor(() => expect(text()).toContain('You’re all set'), { timeout: 10_000 });
    expect(text()).not.toContain('Invite teammates');
    expect(button('Keep setting up')).toBeUndefined();

    await click('Enter workspace');

    await vi.waitFor(() => expect(text()).toBe('Home'), { timeout: 6000 });
    expect(callsTo('/auth/onboarded')).toEqual([undefined]);
  });
});

describe('an invited member without AI', () => {
  it('opens the workspace straight from Essentials', async () => {
    await render();

    await vi.waitFor(() => expect(button('Open workspace')).toBeDefined());
    expect(text()).not.toContain('Invite teammates');
    expect(text()).not.toContain('Connect AI');

    await click('Open workspace');

    await vi.waitFor(() => expect(text()).toBe('Home'), { timeout: 6000 });
    expect(callsTo('/auth/onboarded')).toEqual([undefined]);
    expect(callsTo('/assistant/send')).toEqual([]);
  });
});
