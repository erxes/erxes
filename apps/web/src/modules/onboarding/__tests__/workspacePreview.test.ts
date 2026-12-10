// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  answer,
  click,
  heading,
  nameInput,
  pick,
  render,
  reset,
  setUp,
  type,
  unmount,
} from './onboardingHarness';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(reset);

afterEach(unmount);

const preview = () => document.querySelector('aside');

describe('the workspace preview beside the questions', () => {
  it('shows the name as it is typed, and the starting name once it is cleared', async () => {
    await render();
    await vi.waitFor(() => expect(nameInput()).not.toBeNull());
    await type(nameInput(), 'Nomin Bat');
    expect(preview()?.textContent).toContain('Nomin Bat');

    await type(nameInput(), '');
    expect(preview()?.textContent).toContain('owner');
  });

  it('shows the business and opens on the app as they are picked', async () => {
    await render();
    expect(preview()?.textContent).toContain('Home');

    await click('Continue');
    await answer('Store');
    await vi.waitFor(() => expect(heading()).toBe('Where should erxes open first?'));
    expect(preview()?.textContent).toContain('Store');

    await pick('Contacts');
    await vi.waitFor(() => expect(preview()?.textContent).toContain('Contacts'));
    expect(preview()?.textContent).not.toContain('Home');
  });

  it('holds nothing a keyboard can reach', async () => {
    await render();

    expect(preview()?.querySelectorAll('a, button, input, [tabindex]')).toHaveLength(0);
  });
});
