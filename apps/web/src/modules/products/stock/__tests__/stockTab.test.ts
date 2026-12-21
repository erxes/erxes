// @vitest-environment happy-dom
import { createElement } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import {
  answers,
  callsTo,
  click,
  control,
  mount,
  page,
  serve,
  setUp,
  shows,
} from '~/modules/loyalty/__tests__/loyaltyHarness';
import {
  ACCOUNTING,
  balance,
  inventory,
  location,
  move,
  PHARMACY_ID,
  PRODUCT_ID,
  resetStock,
  serveUnits,
  UB_ID,
} from './stockHarness';

vi.mock('~/modules/auth/session', async () => {
  const loyalty = await import('~/modules/loyalty/__tests__/loyaltyHarness');
  const stock = await import('./stockHarness');

  return {
    useCan: () => (action: string) => stock.member.can(action),
    useSession: () => loyalty.SESSION,
  };
});

const tab = async (text: string) => {
  const { StockTab } = await import('../StockTab');

  return mount('/products', text, createElement(StockTab, { productId: PRODUCT_ID }));
};

/**
 * Paracetamol: 13 in Ulaanbaatar's pharmacy (2 of them reserved, 3 in an expired lot, 4 in a lot on
 * hold) and 20 with no branch.
 */
const serveStock = () => {
  serve();
  serveUnits();
  answers.set('GET /plugins', () => ({ data: [ACCOUNTING] }));
  answers.set('GET /stock-locations', () => ({ data: [location()] }));
  answers.set('GET /product-inventories', () => ({
    data: [
      inventory({ remainder: 13, soonOut: 2, expired: 3, held: 4 }),
      inventory({ branchId: null, departmentId: null, remainder: 20 }),
      inventory({ branchId: 'branch-emptied-01', departmentId: null }),
    ],
  }));
  answers.set('GET /stock-moves/balances', () => ({
    data: [
      balance({
        locationId: null,
        lotId: 'lot-old',
        lotNumber: 'OLD-1',
        expiresOn: '2020-01-31',
        count: 3,
      }),
      balance({
        locationId: 'location-shelf-a1',
        locationName: 'Shelf A1',
        lotId: 'lot-new',
        lotNumber: 'L2099-03',
        expiresOn: '2099-03-31',
        count: 10,
      }),
      balance({
        locationId: 'location-shelf-a1',
        locationName: 'Shelf A1',
        lotId: 'lot-recalled',
        lotNumber: 'RECALL-7',
        expiresOn: '2099-06-30',
        heldAt: '2026-12-02T08:00:00.000Z',
        count: 4,
      }),
      balance({ branchId: null, departmentId: null, count: 20 }),
    ],
  }));
  answers.set('GET /stock-moves', () =>
    page([
      move({
        id: 'move-order-000077',
        source: 'ecommerce',
        docType: 'order',
        docId: 'ORD-78',
        soonOut: 2,
      }),
      move({
        id: 'move-receipt-0001',
        locationId: 'location-shelf-a1',
        lotNumber: 'L2099-03',
        expiresOn: '2099-03-31',
        count: 10,
      }),
    ]),
  );
};

/** Every button that says `name`: one per place for "Moves here". */
const buttonsNamed = (name: string) =>
  [...document.querySelectorAll('button')].filter((button) => button.textContent === name);

beforeAll(() => setUp(import('../StockTab')), 30_000);

afterEach(resetStock);

describe('Product › Stock tab', { timeout: 20_000 }, () => {
  it('shows each place with stock: on hand, reserved, held, expired and what is left to sell', async () => {
    serveStock();

    await tab('Available');

    expect(callsTo('GET', '/product-inventories')[0]?.query.get('productIds')).toBe(PRODUCT_ID);
    expect(document.body.textContent).toMatch(
      /On hand\s*13\s*Reserved\s*2\s*On hold\s*4\s*Expired\s*3\s*Available\s*4/,
    );
    // A place with no held or expired lot says nothing of them.
    expect(document.body.textContent).toMatch(
      /No branch.*On hand\s*20\s*Reserved\s*0\s*Available\s*20/,
    );
    // A place whose every amount is 0 says nothing.
    expect(document.body.textContent).not.toContain('branch-emptied-01');
  });

  it('folds a place out into its shelves and lots, marking the expired and held lots', async () => {
    serveStock();

    await tab('Locations and lots');

    expect(document.body.textContent).not.toContain('No location · OLD-1');
    // Only the pharmacy has shelves or lots to fold out.
    expect(buttonsNamed('Locations and lots')).toHaveLength(1);

    await click(control('Locations and lots'));

    await shows('No location · OLD-1');
    expect(document.body.textContent).toContain('Expired · Jan 31, 2020');
    expect(document.body.textContent).toContain('Shelf A1 · L2099-03');
    expect(document.body.textContent).toContain('Expires Mar 31, 2099');
    expect(document.body.textContent).toMatch(/Shelf A1 · RECALL-7\s*On hold/);
    expect(document.body.textContent).not.toMatch(/L2099-03\s*On hold/);
  });

  it('lists the moves behind the stock, newest first, with their plugin, document and place', async () => {
    serveStock();

    await tab('Accounting · Receipt');

    expect(callsTo('GET', '/stock-moves')[0]?.query.get('productId')).toBe(PRODUCT_ID);
    expect(document.body.textContent).toContain('+10');
    expect(document.body.textContent).toContain('Ulaanbaatar · Pharmacy · Shelf A1 · L2099-03');
    expect(document.body.textContent).toContain('ecommerce · Order');
    // A record's id says nothing to a member.
    expect(document.body.textContent).not.toMatch(/RC-1001|ORD-78/);
    expect(document.body.textContent).toContain('reserved +2');
  });

  it('names core’s own documents, and one it has no word for, without raw types', async () => {
    serveStock();
    answers.set('GET /stock-moves', () =>
      page([
        move({ id: 'move-opening-0001', source: 'core', docType: 'opening', count: 12 }),
        move({ id: 'move-set-00000001', docType: 'inventorySet', count: 1 }),
        move({ id: 'move-custom-00001', docType: 'scrap_note', count: -1 }),
      ]),
    );

    await tab('erxes · Opening stock');

    expect(document.body.textContent).toContain('Accounting · Stock set');
    expect(document.body.textContent).toContain('Accounting · Scrap note');
  });

  it('shows one place’s moves, the place with no branch by `_`, and goes back to all', async () => {
    serveStock();

    await tab('Accounting · Receipt');
    await vi.waitFor(() => expect(buttonsNamed('Moves here')).toHaveLength(2));

    const [pharmacy, none] = buttonsNamed('Moves here');

    await click(pharmacy);
    await shows('Moves in Ulaanbaatar · Pharmacy');
    expect(callsTo('GET', '/stock-moves').at(-1)?.query.get('branchId')).toBe(UB_ID);
    expect(callsTo('GET', '/stock-moves').at(-1)?.query.get('departmentId')).toBe(PHARMACY_ID);

    await click(none);
    await shows('Moves in No branch');
    expect(callsTo('GET', '/stock-moves').at(-1)?.query.get('branchId')).toBe('_');
    expect(callsTo('GET', '/stock-moves').at(-1)?.query.get('departmentId')).toBe('_');

    await click(control('All places'));
    await shows('Moves');
    expect(document.body.textContent).not.toContain('Moves in');
  });

  it('says a product with no stock and no moves has none yet', async () => {
    serve();
    serveUnits();
    answers.set('GET /stock-locations', () => ({ data: [] }));
    answers.set('GET /product-inventories', () => ({ data: [] }));
    answers.set('GET /stock-moves/balances', () => ({ data: [] }));
    answers.set('GET /stock-moves', () => page([]));

    await tab('No stock yet');

    expect(document.body.textContent).toContain('Stock shows here once an app');
    await shows('No moves yet.');
  });

  it('speaks Mongolian', async () => {
    const { i18n } = await import('~/i18n');

    serveStock();
    await i18n.changeLanguage('mn');

    try {
      await tab('Салбаргүй');

      expect(document.body.textContent).toContain('Байгаа');
    } finally {
      await i18n.changeLanguage('en');
    }
  });
});
