// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  answer,
  cards,
  checked,
  click,
  CORE_GOALS,
  heading,
  landed,
  render,
  reset,
  setUp,
  toGoal,
  unmount,
} from './onboardingHarness';
import { install, uninstallAll } from './onboardingPlugins';
import { stubbed } from './sessionStub';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

vi.mock(
  '@module-federation/enhanced/runtime',
  async () => (await import('./onboardingPlugins')).federationModule,
);

beforeAll(setUp);

const goals = [
  { key: 'book', label: 'Take a booking', hint: 'Rooms and guests' },
  { key: 'rates', label: 'Set room rates' },
  { key: 'clean', label: 'Plan cleaning' },
];

beforeEach(() => {
  reset();
  uninstallAll();
  stubbed.role = 'member';
  stubbed.permissions = ['hotel.rooms.view'];
  install('hotel', { onboarding: { goals } });
});

afterEach(() => {
  stubbed.role = 'owner';
  stubbed.permissions = [];
  unmount();
});

describe('the goal question with plugins', () => {
  it('puts a plugin’s goals first, at most two, and lands on its app', async () => {
    await render();
    await toGoal('Sales');

    expect(cards()).toEqual([
      'Take a booking: Rooms and guests',
      'Set room rates',
      'Import customers: From Excel or CSV',
      'Track leads: From first contact to sale',
      'Add products: Names, prices, categories',
      'Look around first: Set up later',
    ]);
    expect(document.querySelector('[role="radio"][aria-checked="true"]')).toBeNull();

    await answer('Set room rates');
    await vi.waitFor(() => expect(heading()).toBe('Where should updates reach you?'));
    await click('Enter workspace');
    await vi.waitFor(() => expect(landed()).toBe('/hotel'));
  });

  it('suggests the goal of the plugin picked as the role', async () => {
    await render();
    await toGoal('Hotel');
    expect(checked('Take a booking')).toBe(true);
  });

  it('leaves out the goals of a plugin the member has no permission in', async () => {
    stubbed.permissions = [];
    await render();
    await toGoal('Sales');

    expect(cards()).toEqual(CORE_GOALS);
  });
});
