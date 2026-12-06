// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  AI,
  callsTo,
  click,
  holdProfile,
  nameInput,
  remember,
  render,
  reset,
  setUp,
  state,
  text,
  type,
  unmount,
  FIRST_QUESTION,
  choose,
} from './onboardingHarness';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(reset);

afterEach(unmount);

const exampleSwitch = () => document.querySelector<HTMLElement>('[role="switch"]');

const emailInput = () => document.querySelector<HTMLInputElement>('input[inputmode="email"]');

const flip = async () => {
  await act(async () => {
    exampleSwitch()?.click();
  });
};

describe('the example data choice', () => {
  it('cannot change while the profile saves, so the workspace opens with what was on screen', async () => {
    const release = holdProfile();

    await render();
    await vi.waitFor(() => expect(exampleSwitch()?.getAttribute('aria-checked')).toBe('true'));
    await type(nameInput(), 'Ada Lovelace');
    await click('Open workspace');

    await vi.waitFor(() => expect(exampleSwitch()?.hasAttribute('data-disabled')).toBe(true));
    await flip();
    await release();

    await vi.waitFor(() =>
      expect(callsTo('/auth/onboarded')).toEqual([{ exampleData: true, language: 'en' }]),
    );
  });

  it('survives starting a new setup chat', async () => {
    state.providers = [AI];
    state.missingThreads.add('gone');
    remember('o1:u1', 2, 'gone');
    await render();

    await vi.waitFor(() => expect(text()).toContain('This setup was deleted'), {
      timeout: 10_000,
    });
    await flip();
    expect(exampleSwitch()?.getAttribute('aria-checked')).toBe('true');

    await click('Start setup again');

    await vi.waitFor(() => expect(text()).toContain(FIRST_QUESTION));
    await choose('Sales & CRM');
    await click('Continue');
    await choose('Another CRM');
    await choose('HubSpot');
    await click('Continue');
    await click('Set up my workspace');

    await vi.waitFor(() => expect(exampleSwitch()).not.toBeNull());
    expect(exampleSwitch()?.getAttribute('aria-checked')).toBe('true');
  });
});

describe('inviting by email', () => {
  it('keeps a pasted address that is not valid in the field to fix', async () => {
    await render();
    await vi.waitFor(() => expect(emailInput()).not.toBeNull());

    await type(emailInput(), 'person@example ');

    expect(emailInput()?.value).toBe('person@example');
  });
});

describe('the name field', () => {
  it('tells assistive technology that a name is required', async () => {
    await render();

    await vi.waitFor(() => expect(nameInput()?.getAttribute('aria-required')).toBe('true'));
  });
});
