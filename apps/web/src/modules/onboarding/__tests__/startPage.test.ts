// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  callsTo,
  checked,
  click,
  heading,
  home,
  pick,
  remember,
  render,
  reset,
  setUp,
  text,
  unmount,
} from './onboardingHarness';
import { stubbed } from './sessionStub';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(reset);

afterEach(unmount);

const atStart = async () => {
  remember('o1:u1', 'start');
  await render();
  await vi.waitFor(() => expect(heading()).toBe('Where should erxes open first?'));
};

describe('a start page saved before', () => {
  it('stays picked and saved, even an app the question leaves out', async () => {
    stubbed.startPage = 'reports';
    await atStart();
    expect(checked('Reports')).toBe(true);

    await click('Continue');

    await vi.waitFor(() => expect(heading()).toBe('Invite your team'));
    expect(callsTo('/auth/appearance')).toEqual([{ startPage: 'reports' }]);
  });

  it('brings no other left-out app to the question', async () => {
    stubbed.startPage = 'reports';
    await atStart();

    expect(text()).toContain('Reports');
    expect(text()).not.toContain('Objects');
  });
});

describe('a start page picked and not saved', () => {
  it('is forgotten once onboarding is finished', async () => {
    await atStart();
    await pick('Contacts');
    await vi.waitFor(() => expect(checked('Contacts')).toBe(true));
    await click('Skip to workspace');
    await vi.waitFor(() => expect(home()).toBe('Home'));
    unmount();

    await atStart();
    expect(checked('Contacts')).toBe(false);
    expect(checked('Home')).toBe(true);
  });
});
