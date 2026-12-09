// @vitest-environment happy-dom
import { createElement } from 'react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import {
  answers,
  callsTo,
  control,
  member,
  mount,
  program,
  reset,
  serve,
  setUp,
} from './loyaltyHarness';

vi.mock('~/modules/auth/session', async () => {
  const harness = await import('./loyaltyHarness');

  return {
    useCan: () => (action: string) => harness.member.can(action),
    useSession: () => harness.SESSION,
  };
});

const list = async (text: string) => {
  const { ProgramsPage } = await import('../programs/ProgramsPage');

  return mount(
    '/settings/loyalty-programs',
    text,
    createElement(
      Routes,
      null,
      createElement(Route, { path: '/settings', element: 'Settings home' }),
      createElement(Route, {
        path: '/settings/loyalty-programs',
        element: createElement(ProgramsPage),
      }),
    ),
  );
};

/** The Sales plugin, installed and on. */
const SALES = { name: 'sales', manifest: { title: 'Sales' }, installation: { status: 'active' } };

const CLUB = program({
  id: 'program-club-00001',
  name: 'Club points',
  pointValue: 250,
  plugins: ['sales'],
  expiryMonths: 12,
  tiers: [
    { key: 'silver', name: 'Silver', minPoints: 0 },
    { key: 'gold', name: 'Gold', minPoints: 1000 },
  ],
});

const OLD = program({
  id: 'program-old-000001',
  name: 'Old stamps',
  archivedAt: '2026-11-01T00:00:00.000Z',
});

/** The table row that names `name`. */
const rowOf = (name: string) =>
  [...document.querySelectorAll('tr')].find((row) => row.textContent?.includes(name));

beforeAll(() => setUp(import('../programs/ProgramsPage')), 30_000);

afterEach(reset);

describe('Settings › Loyalty programmes', { timeout: 20_000 }, () => {
  it('lists every programme, archived ones too, with what a point pays, expiry, tiers and plugins', async () => {
    serve();
    answers.set('GET /plugins', () => ({ data: [SALES] }));
    answers.set('GET /loyalty/programs', () => ({ data: [CLUB, OLD] }));

    await list('Club points');

    expect(callsTo('GET', '/loyalty/programs')[0]?.query.get('includeArchived')).toBe('true');
    // Intl puts a no-break space between the currency and the amount.
    expect(rowOf('Club points')?.textContent).toMatch(/MNT\s2\.50/);
    expect(rowOf('Club points')?.textContent).toContain('After 12 months');
    expect(rowOf('Club points')?.textContent).toContain('Silver → Gold');
    await vi.waitFor(() => expect(rowOf('Club points')?.textContent).toContain('Sales'));
    expect(rowOf('Club points')?.textContent).toContain('Active');
    expect(rowOf('Old stamps')?.textContent).toContain('Never');
    expect(rowOf('Old stamps')?.textContent).toContain('Archived');
    expect(control('Club points', 'a')?.getAttribute('href')).toBe(
      `/settings/loyalty-programs/${CLUB.id}`,
    );
    expect(control('Add programme', 'a')?.getAttribute('href')).toBe(
      '/settings/loyalty-programs/new',
    );
  });

  it('says what a programme is and offers the first to a member who manages them', async () => {
    serve();
    answers.set('GET /loyalty/programs', () => ({ data: [] }));

    await list('No loyalty programmes yet');

    expect(document.body.textContent).toContain('what a point is worth, when points expire');
    expect(
      [...document.querySelectorAll('a')].filter((link) => link.textContent === 'Add programme'),
    ).toHaveLength(2);
  });

  it('shows a member with loyalty.view the programmes, with no way to add one', async () => {
    serve();
    member.can = (action) => action === 'loyalty.view';
    answers.set('GET /loyalty/programs', () => ({ data: [] }));

    await list('No loyalty programmes yet');

    expect(document.body.textContent).toContain(
      'A member who manages loyalty programmes can add the first one.',
    );
    expect(control('Add programme', 'a')).toBeUndefined();
  });

  it('sends a member without loyalty.view back to Settings, asking core nothing', async () => {
    serve();
    member.can = () => false;

    await list('Settings home');

    expect(callsTo('GET', '/loyalty/programs')).toHaveLength(0);
  });

  it('speaks Mongolian', async () => {
    const { i18n } = await import('~/i18n');

    serve();
    answers.set('GET /plugins', () => ({ data: [SALES] }));
    answers.set('GET /loyalty/programs', () => ({ data: [CLUB] }));
    await i18n.changeLanguage('mn');

    try {
      await list('Club points');

      expect(document.body.textContent).toContain('Лоялти хөтөлбөрүүд');
      expect(rowOf('Club points')?.textContent).toContain('12 сарын дараа');
      expect(rowOf('Club points')?.textContent).toContain('Идэвхтэй');
      expect(control('Хөтөлбөр нэмэх', 'a')).toBeDefined();
    } finally {
      await i18n.changeLanguage('en');
    }
  });
});
