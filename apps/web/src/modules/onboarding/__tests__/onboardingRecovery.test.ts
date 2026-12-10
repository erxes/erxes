// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { orpc } from '@erxes/core-contract/client';
import {
  answer,
  button,
  callsTo,
  click,
  heading,
  landed,
  holdMemory,
  holdProfile,
  nameInput,
  queryClient,
  render,
  reset,
  savedStep,
  settle,
  setUp,
  state,
  text,
  type,
  unmount,
} from './onboardingHarness';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(reset);

afterEach(unmount);

describe('the profile name', () => {
  it('asks for a name instead of moving on with a blank one', async () => {
    await render();

    await vi.waitFor(() => expect(nameInput()).not.toBeNull());
    await type(nameInput(), '   ');
    await click('Continue');
    await settle();

    expect(text()).toContain('Enter your name');
    expect(nameInput()?.getAttribute('aria-invalid')).toBe('true');
    expect(callsTo('/users/u1')).toEqual([]);
    expect(heading()).toBe('Welcome to Acme');
  });
});

describe('while the profile saves', () => {
  it('keeps Skip disabled and a late save does not undo a finished onboarding', async () => {
    state.onboardedAt = '2026-12-06T00:00:00.000Z';
    const release = holdProfile();

    await render();
    await act(() => queryClient.query(orpc.auth.me.queryOptions()));
    await click('Continue');

    await vi.waitFor(() => expect(callsTo('/users/u1')).toHaveLength(1));
    await vi.waitFor(() => expect(button('Skip to workspace')?.disabled).toBe(true));
    await click('Skip to workspace');
    expect(callsTo('/auth/onboarded')).toEqual([]);

    await release();

    await vi.waitFor(() => expect(heading()).toBe('What kind of business is Acme?'));
    expect(queryClient.getQueryData(orpc.auth.me.queryKey())?.user.onboardedAt).toBe(
      '2026-12-06T00:00:00.000Z',
    );
  });

  it('locks the name until the save answers, then lets a failed save be corrected', async () => {
    state.failing.add('/core/v1/users/u1');
    const release = holdProfile();

    await render();
    await vi.waitFor(() => expect(button('Continue')).toBeDefined());
    await type(nameInput(), 'Ada Lovelace');
    await click('Continue');

    await vi.waitFor(() => expect(nameInput()?.disabled).toBe(true));

    await release();

    await vi.waitFor(() => expect(nameInput()?.disabled).toBe(false));
    expect(nameInput()?.value).toBe('Ada Lovelace');
    expect(heading()).toBe('Welcome to Acme');
  });
});

describe('an answer still saving when Skip finishes', () => {
  it('does not move the saved screen after onboarding is done', async () => {
    const release = holdMemory();

    await render();
    await click('Continue');
    await answer('Store');
    await vi.waitFor(() => expect(callsTo('/assistant/memories')).toHaveLength(1));

    await click('Skip to workspace');
    await vi.waitFor(() => expect(landed()).toBe('/'));
    await release();
    await settle();

    expect(savedStep('o1:u1')).toBe('profile');
  });
});
