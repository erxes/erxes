// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { orpc } from '@erxes/core-contract/client';
import {
  AI,
  button,
  queryClient,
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
  setUpWorkspace,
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

const startFresh = async () => {
  state.providers = [AI];
  await render();
  await click('Continue');
  await vi.waitFor(() => expect(text()).toContain(FIRST_QUESTION), { timeout: 10_000 });
  await setUpWorkspace();
  await vi.waitFor(() => expect(exampleSwitch()).not.toBeNull());
};

const reload = async () => {
  unmount();
  await render();
  await vi.waitFor(() => expect(exampleSwitch()).not.toBeNull(), { timeout: 10_000 });
};

describe('the example data choice after a reload', () => {
  it('stays on for a fresh start', async () => {
    await startFresh();
    expect(exampleSwitch()?.getAttribute('aria-checked')).toBe('true');

    await reload();

    expect(exampleSwitch()?.getAttribute('aria-checked')).toBe('true');
  });

  it('stays off once the owner turned it off', async () => {
    await startFresh();
    await flip();

    await reload();

    expect(exampleSwitch()?.getAttribute('aria-checked')).toBe('false');
  });
});

describe('inviting by email', () => {
  it('keeps a pasted address that is not valid in the field to fix, with its error read out', async () => {
    await render();
    await vi.waitFor(() => expect(emailInput()).not.toBeNull());

    await type(emailInput(), 'person@example ');

    expect(emailInput()?.value).toBe('person@example');
    const described = emailInput()?.getAttribute('aria-describedby') ?? '';

    expect(document.getElementById(described)?.textContent).toBe('Enter a valid email');
  });
});

describe('a lookup that fails after it loaded', () => {
  it('shows the failure with a retry and keeps the screen', async () => {
    state.providers = [AI];
    await render();
    await vi.waitFor(() => expect(button('Continue')).toBeDefined());

    state.failing.add('/core/v1/assistant/providers');
    await act(() => queryClient.refetchQueries({ queryKey: orpc.assistant.providers.key() }));

    await vi.waitFor(() => expect(button('Try again')).toBeDefined());
    expect(button('Continue')).toBeDefined();

    state.failing.clear();
    await click('Try again');

    await vi.waitFor(() => expect(button('Try again')).toBeUndefined());
  });
});

describe('the name field', () => {
  it('tells assistive technology that a name is required', async () => {
    await render();

    await vi.waitFor(() => expect(nameInput()?.getAttribute('aria-required')).toBe('true'));
  });
});
