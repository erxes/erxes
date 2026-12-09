// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { orpc } from '@erxes/core-contract/client';
import {
  AI,
  button,
  queryClient,
  click,
  nameInput,
  render,
  reset,
  setUp,
  state,
  type,
  unmount,
} from './onboardingHarness';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(reset);

afterEach(unmount);

const emailInput = () => document.querySelector<HTMLInputElement>('input[inputmode="email"]');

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
