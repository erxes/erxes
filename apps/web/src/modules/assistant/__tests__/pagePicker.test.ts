// @vitest-environment happy-dom
import { afterEach, beforeAll, expect, it, vi } from 'vite-plus/test';
import { setUp, show, unmount } from './tourHarness';

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({
    user: { id: 'u1', fullName: 'Saraa Bold', username: null, email: 'saraa@example.com' },
    organization: { id: 'o1', country: 'MN' },
    permissions: [],
  }),
}));

beforeAll(setUp, 60_000);

afterEach(unmount);

it('offers to select part of the page in the panel, which floats over one', async () => {
  await show(
    { kind: 'point', title: 'Look at Filter', path: '/contacts/customers', label: 'Filter' },
    { panelOpen: true },
  );

  await vi.waitFor(() =>
    expect(
      document.querySelector('#assistant-panel button[aria-label="Select part of the page"]'),
    ).not.toBeNull(),
  );
});
