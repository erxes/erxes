// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { MemoryInput } from '@erxes/core-contract/agentMemory';
import { i18n } from '~/i18n';
import {
  answer,
  callsTo,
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

  it('matches the chosen role even when another plugin lists its goal first', async () => {
    uninstallAll();
    stubbed.permissions = ['hotel.rooms.view', 'store.items.view'];
    install('store', { onboarding: { goals: [{ key: 'orders', label: 'Ship orders' }] } });
    install('hotel', { onboarding: { goals } });
    await render();
    await toGoal('Hotel');

    expect(cards()).toContain('Ship orders');
    expect(checked('Take a booking')).toBe(true);
    expect(checked('Ship orders')).toBe(false);
  });

  it('suggests the goal of the plugin picked as the role', async () => {
    await render();
    await toGoal('Hotel');
    expect(checked('Take a booking')).toBe(true);
  });

  it('saves a role and a goal whose translations are too long to remember whole', async () => {
    const role = 'Guest relations '.repeat(60).trim();
    const goal = 'Welcome every guest '.repeat(60).trim();

    install('hotel', {
      onboarding: {
        roles: [{ key: 'guests', label: 'Guest relations' }],
        goals: [{ key: 'welcome', label: 'Welcome every guest' }],
      },
    });
    i18n.addResourceBundle('en', 'hotel', {
      'Guest relations': role,
      'Welcome every guest': goal,
    });

    try {
      await render();
      await toGoal(role);
      await answer(goal);
      await vi.waitFor(() => expect(heading()).toBe('Where should updates reach you?'));
    } finally {
      i18n.removeResourceBundle('en', 'hotel');
    }

    const saved = callsTo('/assistant/memories').map((call) => MemoryInput.parse(call));

    expect(saved.map(({ key }) => key)).toEqual(['member_profile', 'first_goal']);
    expect(role.startsWith(saved[0]?.content ?? 'nothing')).toBe(true);
    expect(goal.startsWith(saved[1]?.content ?? 'nothing')).toBe(true);
  });

  it('leaves out the goals of a plugin the member has no permission in', async () => {
    stubbed.permissions = [];
    await render();
    await toGoal('Sales');

    expect(cards()).toEqual(CORE_GOALS);
  });
});
