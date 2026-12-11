// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  nameInput,
  remember,
  render,
  reset,
  setUp,
  toProfile,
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
    remember('o1:u1', 'last');
    await render();
    await vi.waitFor(() => expect(emailInput()).not.toBeNull());

    await type(emailInput(), 'person@example ');

    expect(emailInput()?.value).toBe('person@example');
    const described = emailInput()?.getAttribute('aria-describedby') ?? '';

    expect(document.getElementById(described)?.textContent).toBe('Enter a valid email');
  });
});

describe('the name field', () => {
  it('tells assistive technology that a name is required', async () => {
    await render();
    await toProfile();

    expect(nameInput()?.getAttribute('aria-required')).toBe('true');
  });
});
