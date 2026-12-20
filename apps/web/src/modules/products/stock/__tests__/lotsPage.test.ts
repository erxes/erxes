// @vitest-environment happy-dom
import { createElement } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import {
  answers,
  callsTo,
  click,
  field,
  mount,
  page,
  serve,
  setUp,
  shows,
  typeText,
} from '~/modules/loyalty/__tests__/loyaltyHarness';
import { bodyFields, lot, member, PRODUCT_ID, resetStock } from './stockHarness';

vi.mock('~/modules/auth/session', async () => {
  const loyalty = await import('~/modules/loyalty/__tests__/loyaltyHarness');
  const stock = await import('./stockHarness');

  return {
    useCan: () => (action: string) => stock.member.can(action),
    useSession: () => loyalty.SESSION,
  };
});

const FRESH = lot();

const OLD = lot({
  id: 'lot-0000000000002',
  number: 'OLD-1',
  expiresOn: '2020-01-31',
  madeOn: '2019-07-01',
  count: 0,
});

const lots = async (text: string, search = '') => {
  const { LotsPage } = await import('../LotsPage');

  return mount(`/products/lots${search}`, text, createElement(LotsPage));
};

/** Paracetamol's two lots, and its name for the Product column. */
const serveLots = () => {
  serve();
  answers.set('GET /stock-lots', () => page([FRESH, OLD]));
  answers.set('GET /products/lookup', () => ({
    data: [{ id: PRODUCT_ID, name: 'Paracetamol 500mg' }],
  }));
};

/** The day `days` after today in Ulaanbaatar, the organisation's time zone. */
const inDays = (days: number) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ulaanbaatar' }).format(
    new Date(),
  );

  const day = new Date(`${today}T00:00:00Z`);

  day.setUTCDate(day.getUTCDate() + days);

  return day.toISOString().slice(0, 10);
};

/** The table row that names `name`, as its text. */
const rowOf = (name: string) =>
  [...document.querySelectorAll('tr')].find((row) => row.textContent?.includes(name));

beforeAll(() => setUp(import('../LotsPage')), 30_000);

afterEach(resetStock);

describe('Products › Lots', { timeout: 20_000 }, () => {
  it('lists each lot with its product, expiry, make day and what is in stock', async () => {
    serveLots();

    await lots('L2099-03');

    await vi.waitFor(() => expect(rowOf('L2099-03')?.textContent).toContain('Paracetamol 500mg'));
    expect(callsTo('GET', '/products/lookup')[0]?.query.get('ids')).toBe(PRODUCT_ID);
    expect(rowOf('L2099-03')?.textContent).toContain('Mar 31, 2099');
    expect(rowOf('L2099-03')?.textContent).not.toContain('Expires');
    expect(rowOf('L2099-03')?.textContent).toContain('None');
    expect(rowOf('L2099-03')?.textContent).toContain('10');
    expect(rowOf('OLD-1')?.textContent).toContain('Expired · Jan 31, 2020');
    expect(rowOf('OLD-1')?.textContent).toContain('Jul 1, 2019');
  });

  it('asks core for lots that expire within the days picked, those in stock, by number', async () => {
    serveLots();

    await lots('L2099-03', '?expiring=30&inStock=true&searchValue=L20');

    const query = callsTo('GET', '/stock-lots').at(-1)?.query;

    expect(query?.get('expiresBy')).toBe(inDays(30));
    expect(query?.get('inStock')).toBe('true');
    expect(query?.get('number')).toBe('L20');
    expect(document.body.textContent).toContain('Within 30 days');
    expect(document.body.textContent).toContain('In stock only');
  });

  it('changes a lot’s dates: a new expiry, and the make day cleared', async () => {
    serveLots();
    answers.set(`PATCH /stock-lots/${OLD.id}`, ({ body }) => ({ ...OLD, ...bodyFields(body) }));

    await lots('OLD-1');
    await click(
      rowOf('OLD-1')?.querySelector<HTMLElement>('[aria-label="Edit dates"]') ?? undefined,
    );
    await shows('Edit dates · OLD-1');

    await typeText(field('Expires'), '2027-06-30');
    await typeText(field('Made'), '');
    await click(
      document.querySelector<HTMLElement>('[role="dialog"] button[type="submit"]') ?? undefined,
    );

    await vi.waitFor(() => expect(callsTo('PATCH', `/stock-lots/${OLD.id}`)).toHaveLength(1));
    expect(callsTo('PATCH', `/stock-lots/${OLD.id}`)[0]?.body).toEqual({
      expiresOn: '2027-06-30',
      madeOn: null,
    });
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  });

  it('shows a member without products.manage the lots, with no way to change their dates', async () => {
    serveLots();
    member.can = () => false;

    await lots('L2099-03');

    expect(document.querySelector('[aria-label="Edit dates"]')).toBeNull();
  });

  it('says where lots come from before there are any', async () => {
    serve();
    answers.set('GET /stock-lots', () => page([]));

    await lots('No lots yet');

    expect(document.body.textContent).toContain('A lot is made when an app receives a product');
  });
});
