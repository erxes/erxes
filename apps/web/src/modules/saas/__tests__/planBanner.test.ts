// @vitest-environment happy-dom
import type { SubscriptionInfo } from '@erxes/core-contract';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { i18n, i18nReady } from '~/i18n';
import { PlanBanner } from '../PlanBanner';

type PlanPlugin = SubscriptionInfo['plugins'][number];

const left = (code: string, title: string, readOnlyUntil: string): PlanPlugin => ({
  code,
  title,
  tier: null,
  status: null,
  access: 'read_only',
  readOnlyUntil,
  installed: true,
});

const booking = left('booking', 'Booking', '2026-12-31T08:00:00.000Z');

const retrying: PlanPlugin = {
  ...left('sales', 'Sales', ''),
  tier: 'pro',
  status: 'past_due',
  access: 'warning',
  readOnlyUntil: null,
};

/** The plan erxes.io answers with; each test sets it. */
let plan: SubscriptionInfo;

const planOf = (
  plugins: PlanPlugin[],
  organizationStatus: SubscriptionInfo['organizationStatus'] = 'active',
): SubscriptionInfo => ({
  saas: true,
  pluginsManaged: true,
  aiLocked: false,
  organizationStatus,
  plugins,
  manageUrl: null,
  checkedAt: null,
});

let root: Root | undefined;
let page: HTMLElement;

/** Opens the app afresh, as a reload does: only what the browser stored is kept. */
const open = async (next: SubscriptionInfo) => {
  act(() => root?.unmount());
  plan = next;
  page = document.createElement('div');
  root = createRoot(page);

  const client = new QueryClient();

  await act(async () =>
    root?.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(MemoryRouter, null, createElement(PlanBanner)),
      ),
    ),
  );
  await vi.waitFor(() => expect(client.getQueryCache().getAll()[0]?.state.status).toBe('success'));
  // React Query tells the page about the answer in a later task.
  await act(async () => void (await new Promise((drawn) => setTimeout(drawn))));
};

const hide = () =>
  [...page.querySelectorAll('button')].find((found) => found.textContent === "Don't show again");

describe('plan banner', () => {
  beforeAll(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal('fetch', async () => Response.json(plan));
    await i18nReady;
    await i18n.loadNamespaces(['workspace']);
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
  });

  it('stays hidden after "Don\'t show again", until a plugin leaves the plan anew', async () => {
    await open(planOf([booking]));
    expect(page.textContent).toContain('Booking left your plan');

    await act(async () => hide()?.click());
    expect(page.textContent).toBe('');

    await open(planOf([booking]));
    expect(page.textContent).toBe('');

    // Another plugin leaves: the notice is about that one only.
    await open(planOf([booking, left('hr', 'HR', '2027-01-20T08:00:00.000Z')]));
    expect(page.textContent).toContain('HR left your plan');
    expect(page.textContent).not.toContain('Booking');

    // Booking was bought again, then left once more.
    await open(planOf([{ ...booking, readOnlyUntil: '2027-06-30T08:00:00.000Z' }]));
    expect(page.textContent).toContain('Booking left your plan');
  });

  it('still says a payment is retrying or the workspace is disabled, with nothing to hide', async () => {
    const pms = left('pms', 'PMS', '2027-02-10T08:00:00.000Z');

    await open(planOf([pms, retrying]));
    await act(async () => hide()?.click());
    expect(page.textContent).toContain('The payment for Sales');
    expect(hide()).toBeUndefined();

    await open(planOf([pms], 'suspended'));
    expect(page.textContent).toContain('This workspace is disabled');
    expect(hide()).toBeUndefined();
  });
});
