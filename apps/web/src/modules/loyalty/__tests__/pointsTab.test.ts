// @vitest-environment happy-dom
import type { CompanyWithValues, CustomerWithValues } from '@erxes/core-contract';
import { createElement } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import {
  answers,
  BAT_ID,
  balance,
  callsTo,
  click,
  control,
  entry,
  member,
  mount,
  page,
  program,
  reset,
  serve,
  setUp,
  shows,
} from './loyaltyHarness';

vi.mock('~/modules/auth/session', async () => {
  const harness = await import('./loyaltyHarness');

  return {
    useCan: () => (action: string) => harness.member.can(action),
    useSession: () => harness.SESSION,
  };
});

const CREATED = '2026-11-01T00:00:00.000Z';

/** The browser's scroll watcher; what it returns brings every watched list end into view. */
const watchScroll = () => {
  const reports = new Set<() => void>();

  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private readonly inView: () => void;

      constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
        this.inView = () => report([{ isIntersecting: true }]);
      }

      observe() {
        reports.add(this.inView);
      }

      disconnect() {
        reports.delete(this.inView);
      }
    },
  );

  return () => {
    for (const report of reports) report();
  };
};

/** What a customer and a company have alike. */
const record = {
  avatarUrl: null,
  primaryEmail: null,
  emails: [],
  primaryPhone: null,
  phones: [],
  code: null,
  description: null,
  ownerId: null,
  state: 'customer',
  leadStageId: null,
  leadStageChangedAt: null,
  disqualifyReason: null,
  source: 'manual',
  sourceDetails: {},
  convertedAt: null,
  lastActivityAt: CREATED,
  createdAt: CREATED,
  updatedAt: CREATED,
  tagIds: [],
  values: {},
} satisfies Partial<CustomerWithValues & CompanyWithValues>;

const BAT = {
  ...record,
  id: BAT_ID,
  firstName: 'Bat',
  middleName: null,
  lastName: 'Dorj',
  sex: null,
  birthDate: null,
  position: null,
  department: null,
} satisfies CustomerWithValues;

const ACME = {
  ...record,
  id: 'company-acme-00001',
  primaryName: 'Acme LLC',
  names: ['Acme LLC'],
  website: null,
  industry: null,
  size: null,
  businessType: null,
  registrationNumber: null,
} satisfies CompanyWithValues;

/** Tiers set by members and plugins; points last a year. */
const CLUB = program({
  name: 'Club points',
  pointValue: 1000,
  expiryMonths: 12,
  tiers: [
    { key: 'silver', name: 'Silver', minPoints: null },
    { key: 'gold', name: 'Gold', minPoints: null },
  ],
});

const tab = async (text: string, ownerType: 'customer' | 'company' = 'customer') => {
  const { PointsTab } = await import('../points/PointsTab');

  return mount('/contacts', text, createElement(PointsTab, { ownerType, ownerId: BAT_ID }));
};

/** A record in core's side panel, as a list opens it (`/detail/customer/<id>`). */
const panel = async (path: string, text: string) => {
  const { PanelRecordOpener } = await import('~/modules/side-panel/PanelRecordOpener');
  const { SidePanelLayout } = await import('~/modules/side-panel/SidePanelLayout');

  return mount(`/contacts?panel=${path}`, text, [
    createElement(PanelRecordOpener, { key: 'page' }, null),
    createElement(SidePanelLayout, { key: 'panel' }),
  ]);
};

/** Opens the Points tab: from the tab bar, or from More when the bar is full. */
const openPointsTab = async () => {
  const inBar = document.querySelector<HTMLElement>('[data-panel-tab="points"]');

  if (inBar) {
    await click(inBar);

    return;
  }

  await click(
    [...document.querySelectorAll<HTMLElement>('button')].find((button) =>
      button.textContent?.includes('More'),
    ),
  );
  await vi.waitFor(() => expect(control('Points', '[role="menuitem"]')).toBeDefined());
  await click(control('Points', '[role="menuitem"]'));
};

/** The row of the panel labelled `label`, as its text. */
const rowText = (label: string) =>
  [...document.querySelectorAll('label')]
    .find((element) => element.textContent === label)
    ?.closest('.grid')?.textContent;

// The records' views load the first time one opens; cold, that is slow while every file runs.
beforeAll(
  () =>
    setUp(
      import('../points/PointsTab'),
      import('~/modules/side-panel/SidePanelLayout'),
      import('~/modules/side-panel/PanelRecordOpener'),
      import('~/modules/side-panel/SidePanelSavedRecord'),
    ),
  60_000,
);

afterEach(reset);

describe('the Points tab', { timeout: 20_000 }, () => {
  it('shows on a customer’s record, with their points in each programme', async () => {
    serve();
    answers.set(`GET /customers/${BAT_ID}`, () => BAT);
    answers.set('GET /loyalty/programs', () => ({ data: [CLUB] }));
    answers.set('GET /loyalty/balance', () => ({
      data: [
        balance({
          balance: 1250,
          earnedLifetime: 4000,
          tier: 'gold',
          nextExpiry: { points: 300, at: '2027-01-01T00:00:00.000Z' },
        }),
      ],
    }));
    answers.set('GET /loyalty/entries', () => page([]));

    await panel(`/detail/customer/${BAT_ID}`, 'Bat Dorj');
    await openPointsTab();
    await shows('Club points');

    const asked = callsTo('GET', '/loyalty/balance')[0]?.query;

    expect([asked?.get('ownerType'), asked?.get('ownerId')]).toEqual(['customer', BAT_ID]);
    // A point pays MNT 10.00: 1,250 of them pay MNT 12,500.00.
    expect(rowText('Balance')).toMatch(/1,250 points · worth MNT\s12,500\.00/);
    expect(rowText('Tier')).toContain('Gold');
    expect(rowText('Next expiry')).toContain('300 points on Jan 1, 2027');
    expect(rowText('Earned in all')).toContain('4,000 points');
  });

  it('shows on a company’s record, asking for the company’s points', async () => {
    serve();
    answers.set(`GET /companies/${ACME.id}`, () => ACME);
    answers.set('GET /loyalty/programs', () => ({ data: [CLUB] }));
    answers.set('GET /loyalty/balance', () => ({ data: [balance({ ownerType: 'company' })] }));
    answers.set('GET /loyalty/entries', () => page([]));

    await panel(`/detail/company/${ACME.id}`, 'Acme LLC');
    await openPointsTab();
    await shows('Club points');

    const asked = callsTo('GET', '/loyalty/balance')[0]?.query;

    expect([asked?.get('ownerType'), asked?.get('ownerId')]).toEqual(['company', ACME.id]);
  });

  it('is not on a record for a member without loyalty.view', async () => {
    serve();
    member.can = (action) => !action.startsWith('loyalty.');
    answers.set(`GET /customers/${BAT_ID}`, () => BAT);

    await panel(`/detail/customer/${BAT_ID}`, 'Bat Dorj');

    expect(document.querySelector('[data-panel-tab="activity"]')).not.toBeNull();
    expect(document.querySelector('[data-panel-tab="points"]')).toBeNull();
    expect(callsTo('GET', '/loyalty/balance')).toHaveLength(0);
  });

  it('lists every change, newest first, saying who made it and for what', async () => {
    serve();
    answers.set('GET /plugins', () => ({
      data: [{ name: 'sales', manifest: { title: 'Sales' }, installation: { status: 'active' } }],
    }));
    answers.set('GET /users', () =>
      page([{ id: 'member-dulmaa-0001', fullName: 'Dulmaa Bold', email: 'dulmaa@acme.test' }]),
    );
    answers.set('GET /loyalty/programs', () => ({ data: [CLUB] }));
    answers.set('GET /loyalty/balance', () => ({ data: [balance({ balance: 60 })] }));
    answers.set('GET /loyalty/entries', () =>
      page([
        entry({ id: 'entry-4', kind: 'reverse', amount: -40, source: 'sales' }),
        entry({
          id: 'entry-3',
          kind: 'adjust',
          amount: -10,
          note: 'Late order',
          createdBy: 'member-dulmaa-0001',
        }),
        entry({
          id: 'entry-2',
          kind: 'spend',
          amount: -50,
          source: 'sales',
          targetType: 'order',
          targetId: 'R2',
        }),
        entry({
          id: 'entry-1',
          kind: 'earn',
          amount: 160,
          source: 'sales',
          targetType: 'order',
          targetId: 'R1',
        }),
      ]),
    );

    await tab('History');
    // Names come with the team list and the plugins' titles.
    await shows('Dulmaa Bold · Late order');
    await shows('Sales · order R1');

    const rows = [...document.querySelectorAll('li')].map((row) => row.textContent);

    expect(rows[0]).toMatch(/Earning reversed.*-40.*Sales/);
    expect(rows[1]).toMatch(/Adjusted by hand.*-10.*Dulmaa Bold · Late order/);
    expect(rows[2]).toMatch(/Spent.*-50.*Sales · order R2/);
    expect(rows[3]).toMatch(/Earned.*\+160.*Sales · order R1/);

    const asked = callsTo('GET', '/loyalty/entries')[0]?.query;

    expect([asked?.get('ownerType'), asked?.get('ownerId')]).toEqual(['customer', BAT_ID]);
  });

  it('loads older changes as the list scrolls to its end', async () => {
    const reachEnd = watchScroll();

    serve();
    answers.set('GET /loyalty/programs', () => ({ data: [CLUB] }));
    answers.set('GET /loyalty/balance', () => ({ data: [balance()] }));
    answers.set('GET /loyalty/entries', ({ query }) =>
      query.get('cursor') === 'page-2'
        ? page([entry({ id: 'entry-old', kind: 'expire', amount: -5 })])
        : page([entry({ id: 'entry-new', kind: 'earn', amount: 20 })], 'page-2'),
    );

    await tab('Club points');
    await shows('+20');
    expect(document.body.textContent).not.toContain('Expired');

    await vi.waitFor(() => {
      reachEnd();
      expect(document.body.textContent).toContain('Expired');
    });
    expect(callsTo('GET', '/loyalty/entries')[1]?.query.get('cursor')).toBe('page-2');
  });

  it('points a member who manages programmes to the first, when there is none', async () => {
    serve();
    answers.set('GET /loyalty/programs', () => ({ data: [] }));
    answers.set('GET /loyalty/balance', () => ({ data: [] }));
    answers.set('GET /loyalty/entries', () => page([]));

    await tab('No loyalty programmes yet');

    expect(control('Add a programme', 'a')?.getAttribute('href')).toBe(
      '/settings/loyalty-programs/new',
    );
    expect(document.body.textContent).not.toContain('No points yet');
  });

  it('tells a member who can only look who adds programmes', async () => {
    serve();
    member.can = (action) => action === 'loyalty.view';
    answers.set('GET /loyalty/programs', () => ({ data: [] }));
    answers.set('GET /loyalty/balance', () => ({ data: [] }));
    answers.set('GET /loyalty/entries', () => page([]));

    await tab('A member who manages loyalty programmes can add one in Settings.');

    expect(control('Add a programme', 'a')).toBeUndefined();
  });
});
