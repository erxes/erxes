// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { orpc } from '@erxes/core-contract/client';
import {
  AI,
  button,
  callsTo,
  click,
  holdProfile,
  nameInput,
  pickSales,
  queryClient,
  remember,
  render,
  reset,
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

describe('Essentials name', () => {
  it('asks for a name instead of moving on with a blank one', async () => {
    await render();

    await vi.waitFor(() => expect(nameInput()).not.toBeNull());
    await type(nameInput(), '   ');
    await click('Open workspace');
    await settle();

    expect(text()).toContain('Enter your name');
    expect(nameInput()?.getAttribute('aria-invalid')).toBe('true');
    expect(callsTo('/users/u1')).toEqual([]);
    expect(callsTo('/auth/onboarded')).toEqual([]);
  });
});

describe('while the profile saves', () => {
  it('keeps Skip disabled and a late save does not undo a finished onboarding', async () => {
    state.providers = [AI];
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

    await vi.waitFor(() => expect(text()).toContain('Tell me about Acme'), { timeout: 10_000 });
    expect(queryClient.getQueryData(orpc.auth.me.queryKey())?.user.onboardedAt).toBe(
      '2026-12-06T00:00:00.000Z',
    );
  });

  it('locks the name until the save answers, then lets a failed save be corrected', async () => {
    state.providers = [AI];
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
    expect(text()).not.toContain('Tell me about Acme');
  });
});

describe('a saved setup chat that was deleted', () => {
  it('offers a fresh chat that starts without the old thread', async () => {
    state.providers = [AI];
    state.missingThreads.add('gone');
    remember('o1:u1', 2, 'gone');
    await render();

    await vi.waitFor(() => expect(text()).toContain('Previous setup chat was deleted'), {
      timeout: 10_000,
    });

    await click('Start new setup chat');

    await vi.waitFor(() => expect(text()).toContain('Tell me about Acme'));
    await pickSales();
    await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(1));
    expect(callsTo('/assistant/send')[0]).not.toHaveProperty('threadId');
  });
});
