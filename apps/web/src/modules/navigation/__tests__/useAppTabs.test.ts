// @vitest-environment happy-dom
import { IconCalculator, IconUsers } from '@tabler/icons-react';
import { getDefaultStore } from 'jotai';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it } from 'vite-plus/test';
import { pickingState } from '~/modules/assistant/pickerSession';
import type { NavApp } from '../apps';
import { useAppTabs } from '../useAppTabs';

const ACCOUNTING: NavApp = {
  id: 'accounting',
  label: 'Accounting',
  icon: IconCalculator,
  path: 'accounting',
  kind: 'plugin',
};

const HR: NavApp = { id: 'hr', label: 'HR', icon: IconUsers, path: 'hr', kind: 'plugin' };

let root: Root | undefined;

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

/** The app tabs at an address: a link to each of `addresses`, and accounting's tab. */
const Tabs = ({ addresses }: { addresses: string[] }) => {
  const { open } = useAppTabs([ACCOUNTING, HR]);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();

  return createElement(
    'div',
    null,
    createElement('output', null, pathname + search),
    ...addresses.map((path) =>
      createElement('button', { key: path, value: path, onClick: () => void navigate(path) }),
    ),
    createElement('button', { value: 'tab', onClick: () => open(ACCOUNTING) }),
  );
};

const click = (value: string) =>
  act(() => document.querySelector<HTMLButtonElement>(`button[value="${value}"]`)?.click());

/** Visits each address in turn, then switches back to accounting's tab. */
const visitThenReopenAccounting = async (...addresses: string[]) => {
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      createElement(MemoryRouter, { initialEntries: ['/hr'] }, createElement(Tabs, { addresses })),
    );
  });

  for (const path of addresses) click(path);
  click('tab');

  return document.querySelector('output')?.textContent;
};

describe('switching back to an app tab', () => {
  it('returns to the page the app was on', async () => {
    expect(await visitThenReopenAccounting('/accounting/journal-reports', '/hr')).toBe(
      '/accounting/journal-reports',
    );
  });

  it('never returns to a print page', async () => {
    expect(
      await visitThenReopenAccounting(
        '/accounting/journal-reports',
        '/accounting/print/journal?from=2026-01-01',
        '/hr',
      ),
    ).toBe('/accounting/journal-reports');
  });

  it('returns to a page whose deeper segment is named print', async () => {
    expect(await visitThenReopenAccounting('/accounting/transaction/print?id=t1', '/hr')).toBe(
      '/accounting/transaction/print?id=t1',
    );
  });

  it('never returns to a page the member only selected parts of', async () => {
    const store = getDefaultStore();

    await visitThenReopenAccounting('/accounting/ledger', '/accounting/journal-reports', '/hr');
    act(() =>
      store.set(pickingState, { owner: 'draft', limit: 3, from: '/hr', state: null, result: null }),
    );
    click('/accounting/ledger');
    click('/hr');
    act(() => store.set(pickingState, null));
    click('tab');

    expect(document.querySelector('output')?.textContent).toBe('/accounting/journal-reports');
  });
});
