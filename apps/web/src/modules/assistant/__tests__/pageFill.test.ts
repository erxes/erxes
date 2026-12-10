// @vitest-environment happy-dom
import type { AssistantPageAction } from '@erxes/core-contract';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { setUp, show, start, ticked, unmount, wait } from './tourHarness';

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({
    user: { id: 'u1', fullName: 'Saraa Bold', username: null, email: 'saraa@example.com' },
    organization: { id: 'o1', country: 'MN' },
    permissions: [],
  }),
}));

const fill = (values: NonNullable<AssistantPageAction['values']>): AssistantPageAction => ({
  kind: 'fill',
  title: 'Fill the customer',
  path: '/contacts/customers',
  values,
});

const firstName = () => document.querySelector<HTMLInputElement>('input[name="firstName"]')?.value;

const rings = () => document.querySelectorAll('[aria-hidden] .border-primary-text').length;

const text = () => document.body.textContent;

beforeAll(setUp, 60_000);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  unmount();
  vi.useRealTimers();
});

describe('a form the assistant fills', () => {
  it('is ticked once every field is filled', async () => {
    await show(fill({ firstName: 'Bold' }));
    await start();

    expect(firstName()).toBe('Bold');
    expect(ticked()).toBe(true);
    expect(text()).not.toContain('Not on this page');
  });

  it('rings the fields it filled and names the missing ones, without a tick', async () => {
    await show(fill({ firstName: 'Bold', nickname: 'Boldoo' }));
    await start();
    await wait(5500);

    expect(firstName()).toBe('Bold');
    expect(rings()).toBeGreaterThan(0);
    expect(text()).toContain('Not on this page: nickname');
    expect(ticked()).toBe(false);
  });
});
