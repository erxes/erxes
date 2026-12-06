// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  AI,
  callsTo,
  click,
  remember,
  render,
  reset,
  setUp,
  state,
  unmount,
} from './onboardingHarness';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

vi.mock('../components/StudioStep', () => {
  throw new Error('Setup could not load');
});

beforeAll(setUp);

beforeEach(reset);

afterEach(unmount);

describe('when the setup step cannot load', () => {
  it('still lets the owner go to the workspace', async () => {
    state.providers = [AI];
    remember('o1:u1', 2);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await render();

    await click('Skip to workspace');

    await vi.waitFor(() =>
      expect(callsTo('/auth/onboarded')).toEqual([{ exampleData: false, language: 'en' }]),
    );
  });
});
