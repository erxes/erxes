// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  button,
  callsTo,
  click,
  holdPlan,
  remember,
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
  remember('o1:u1', 'last');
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

describe('a self-hosted owner with no AI provider, on the last screen', () => {
  it('can connect one and then set the workspace up with AI', async () => {
    await render();

    await vi.waitFor(() => expect(text()).toContain('Connect AI'));
    expect(button('Set up with AI')).toBeUndefined();

    await connect('sk-good');

    await vi.waitFor(() => expect(button('Set up with AI')).toBeDefined());
    expect(JSON.stringify(callsTo('/integrations/openai/connections'))).toContain(
      '"scope":"org","keys":{"apiKey":"sk-good"}',
    );
    expect(text()).not.toContain('Connect AI');
    expect(callsTo('/auth/onboarded')).toEqual([]);
  });

  it('shows a refused key in the card and keeps Enter workspace', async () => {
    state.aiKeyRefused = true;
    await render();
    await vi.waitFor(() => expect(text()).toContain('Connect AI'));

    await connect('sk-wrong');

    await vi.waitFor(() =>
      expect(aiCard()?.querySelector('[role="alert"]')?.textContent).toBe('GATEWAY_REFUSED'),
    );
    expect(apiKey()).not.toBeNull();
    expect(button('Enter workspace')?.disabled).toBe(false);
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

  it('waits for the plan before offering Connect AI', async () => {
    const release = holdPlan();

    await render();
    await vi.waitFor(() => expect(button('Enter workspace')).toBeDefined());
    expect(text()).not.toContain('Connect AI');

    await release();

    await vi.waitFor(() => expect(text()).toContain('Connect AI'));
  });

  it('enters the workspace when the card is left alone', async () => {
    await render();
    await vi.waitFor(() => expect(text()).toContain('Connect AI'));

    await click('Enter workspace');

    await vi.waitFor(() => expect(callsTo('/auth/onboarded')).toEqual([undefined]));
    expect(callsTo('/integrations/openai/connections')).toEqual([]);
  });
});
