// @vitest-environment happy-dom
import { createElement } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import {
  answers,
  callsTo,
  click,
  control,
  field,
  mount,
  page,
  serve,
  setUp,
  shows,
  typeText,
} from '~/modules/loyalty/__tests__/loyaltyHarness';
import { bodyFields, lot, member, move, PRODUCT_ID, resetStock } from './stockHarness';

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

const HELD = lot({
  id: 'lot-0000000000003',
  number: 'RECALL-7',
  heldAt: '2026-12-02T08:00:00.000Z',
  holdReason: 'Supplier recall',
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

/** Opens the actions of the row that names `name`. */
const openActions = async (name: string) =>
  click(rowOf(name)?.querySelector<HTMLElement>('[aria-label="Lot actions"]') ?? undefined);

/** Opens the actions of the row that names `name` and picks `action`. */
const pick = async (name: string, action: string) => {
  await openActions(name);
  await vi.waitFor(() => expect(control(action, '[role="menuitem"]')).toBeDefined());
  await click(control(action, '[role="menuitem"]'));
};

const submit = () =>
  click(document.querySelector<HTMLElement>('[role="dialog"] button[type="submit"]') ?? undefined);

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
    await pick('OLD-1', 'Edit dates');
    await shows('Edit dates · OLD-1');

    await typeText(field('Expires'), '2027-06-30');
    await typeText(field('Made'), '');
    await submit();

    await vi.waitFor(() => expect(callsTo('PATCH', `/stock-lots/${OLD.id}`)).toHaveLength(1));
    expect(callsTo('PATCH', `/stock-lots/${OLD.id}`)[0]?.body).toEqual({
      expiresOn: '2027-06-30',
      madeOn: null,
    });
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  });

  it('puts a lot on hold with a reason, and says why in its row', async () => {
    serveLots();
    answers.set(`PATCH /stock-lots/${FRESH.id}`, ({ body }) => ({
      ...FRESH,
      ...bodyFields(body),
      heldAt: '2026-12-02T08:00:00.000Z',
    }));

    await lots('L2099-03');
    expect(rowOf('L2099-03')?.textContent).toContain('For sale');

    await pick('L2099-03', 'Put on hold');
    await shows('Put on hold · L2099-03');

    // No reason, no hold.
    await submit();
    await shows('Enter a reason');
    expect(callsTo('PATCH', `/stock-lots/${FRESH.id}`)).toHaveLength(0);

    await typeText(field('Reason'), 'Supplier recall');
    await submit();

    await vi.waitFor(() => expect(callsTo('PATCH', `/stock-lots/${FRESH.id}`)).toHaveLength(1));
    expect(callsTo('PATCH', `/stock-lots/${FRESH.id}`)[0]?.body).toEqual({
      holdReason: 'Supplier recall',
    });
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  });

  it('releases a held lot', async () => {
    serve();
    answers.set('GET /stock-lots', () => page([HELD]));
    answers.set('GET /products/lookup', () => ({ data: [] }));
    answers.set(`PATCH /stock-lots/${HELD.id}`, () => ({
      ...HELD,
      heldAt: null,
      holdReason: null,
    }));

    await lots('RECALL-7');
    expect(rowOf('RECALL-7')?.textContent).toContain('On holdSupplier recall');

    await pick('RECALL-7', 'Release');

    await shows('Lot RECALL-7 is for sale again');
    expect(callsTo('PATCH', `/stock-lots/${HELD.id}`)[0]?.body).toEqual({ holdReason: null });
  });

  it('asks core for only the lots on hold', async () => {
    serveLots();

    await lots('L2099-03', '?held=true');

    expect(callsTo('GET', '/stock-lots').at(-1)?.query.get('held')).toBe('true');
    expect(document.body.textContent).toContain('On hold only');
  });

  it('opens a lot’s history: the moves that name it', async () => {
    serveLots();
    answers.set('GET /stock-moves', () =>
      page([move({ lotId: OLD.id, lotNumber: 'OLD-1', count: 5 })]),
    );

    await lots('OLD-1');
    await click(control('OLD-1'));

    await shows('History · OLD-1');
    await shows('accounting · Receipt');
    expect(callsTo('GET', '/stock-moves').at(-1)?.query.get('lotId')).toBe(OLD.id);
  });

  it('shows a member without products.manage the lots and their history, and no way to change them', async () => {
    serveLots();
    member.can = () => false;

    await lots('L2099-03');
    await openActions('L2099-03');
    await vi.waitFor(() => expect(control('History', '[role="menuitem"]')).toBeDefined());

    expect(control('Edit dates', '[role="menuitem"]')).toBeUndefined();
    expect(control('Put on hold', '[role="menuitem"]')).toBeUndefined();
  });

  it('says where lots come from before there are any', async () => {
    serve();
    answers.set('GET /stock-lots', () => page([]));

    await lots('No lots yet');

    expect(document.body.textContent).toContain('A lot is made when an app receives a product');
  });
});
