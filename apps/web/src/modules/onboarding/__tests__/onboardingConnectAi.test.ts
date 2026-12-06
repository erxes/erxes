// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  button,
  callsTo,
  click,
  holdPlan,
  holdProfile,
  holdProviders,
  nameInput,
  FIRST_QUESTION,
  render,
  reset,
  setUp,
  state,
  text,
  type,
  unmount,
} from './onboardingHarness';
import { stubbed } from './sessionStub';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(() => {
  reset();
  state.saas = false;
  stubbed.hasPassword = true;
});

afterEach(() => {
  stubbed.hasPassword = false;
  unmount();
});

const aiCard = () =>
  [...document.querySelectorAll('details')].find((element) =>
    element.querySelector('summary')?.textContent?.includes('Connect AI'),
  );

const apiKey = () => aiCard()?.querySelector('input') ?? null;

const connect = async (key: string) => {
  await act(async () => {
    aiCard()?.querySelector('summary')?.click();
  });
  await type(apiKey(), key);
  await click('Connect');
};

describe('a self-hosted owner with no AI provider', () => {
  it('can connect one in step 1 and continue into setup', async () => {
    await render();

    await vi.waitFor(() => expect(text()).toContain('Connect AI'));
    expect(button('Open workspace')).toBeDefined();

    await connect('sk-good');

    await vi.waitFor(() => expect(button('Continue')).toBeDefined());
    expect(JSON.stringify(callsTo('/integrations/openai/connections'))).toContain(
      '"scope":"org","keys":{"apiKey":"sk-good"}',
    );
    expect(text()).toContain('Setup');
    expect(text()).not.toContain('Connect AI');

    await click('Continue');

    await vi.waitFor(() => expect(text()).toContain(FIRST_QUESTION), { timeout: 10_000 });
  });

  it('shows a refused key in the card and keeps the plain path', async () => {
    state.aiKeyRefused = true;
    await render();
    await vi.waitFor(() => expect(text()).toContain('Connect AI'));

    await connect('sk-wrong');

    await vi.waitFor(() =>
      expect(aiCard()?.querySelector('[role="alert"]')?.textContent).toBe('GATEWAY_REFUSED'),
    );
    expect(apiKey()).not.toBeNull();
    expect(button('Open workspace')).toBeDefined();
  });

  it('shows a failed plan lookup with a retry', async () => {
    state.failing.add('/core/v1/plan');
    await render();

    await vi.waitFor(() => expect(button('Try again')).toBeDefined());

    state.failing.clear();
    await click('Try again');

    await vi.waitFor(() => expect(button('Try again')).toBeUndefined());
  });

  it('shows a failed provider list with a retry instead of hiding the card', async () => {
    state.failing.add('/core/v1/integrations');
    await render();

    await vi.waitFor(() => expect(button('Try again')).toBeDefined());

    state.failing.clear();
    await click('Try again');

    await vi.waitFor(() => expect(text()).toContain('Connect AI'));
  });

  it('shows a failed connections lookup in the card instead of guessing a name', async () => {
    state.failing.add('/core/v1/integrations/connections');
    await render();
    await vi.waitFor(() => expect(text()).toContain('Connect AI'));

    await act(async () => {
      aiCard()?.querySelector('summary')?.click();
    });

    await vi.waitFor(() =>
      expect(
        [...(aiCard()?.querySelectorAll('button') ?? [])].some(
          (element) => element.textContent?.trim() === 'Try again',
        ),
      ).toBe(true),
    );
  });

  it('opens setup, not the workspace, when AI is connected while the name saves', async () => {
    const release = holdProfile();

    await render();
    await vi.waitFor(() => expect(text()).toContain('Connect AI'));
    await type(nameInput(), 'Ada Lovelace');
    await click('Open workspace');
    await vi.waitFor(() => expect(callsTo('/users/u1')).toHaveLength(1));

    await connect('sk-good');
    await vi.waitFor(() => expect(text()).not.toContain('Connect AI'));
    await release();

    await vi.waitFor(() => expect(text()).toContain(FIRST_QUESTION), { timeout: 10_000 });
    expect(callsTo('/auth/onboarded')).toEqual([]);
  });

  it('waits for the plan before offering Connect AI', async () => {
    const release = holdPlan();

    await render();
    await vi.waitFor(() => expect(button('Open workspace')).toBeDefined());
    expect(text()).not.toContain('Connect AI');

    await release();

    await vi.waitFor(() => expect(text()).toContain('Connect AI'));
  });

  it('opens setup when Open workspace is clicked before the provider list refreshes', async () => {
    await render();
    await vi.waitFor(() => expect(text()).toContain('Connect AI'));

    const release = holdProviders();

    await connect('sk-good');
    await click('Open workspace');
    await release();

    await vi.waitFor(() => expect(text()).toContain(FIRST_QUESTION), { timeout: 10_000 });
    expect(callsTo('/auth/onboarded')).toEqual([]);
  });

  it('opens the workspace as before when the card is left alone', async () => {
    await render();
    await vi.waitFor(() => expect(text()).toContain('Connect AI'));

    await click('Open workspace');

    await vi.waitFor(() =>
      expect(callsTo('/auth/onboarded')).toEqual([{ exampleData: true, language: 'en' }]),
    );
    expect(callsTo('/integrations/openai/connections')).toEqual([]);
  });
});
