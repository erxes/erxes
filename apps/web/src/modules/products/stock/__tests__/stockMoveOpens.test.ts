// @vitest-environment happy-dom
import { RecordOpenerProvider } from 'erxes-ui';
import { createElement } from 'react';
import { afterEach, beforeAll, expect, it, vi } from 'vite-plus/test';
import {
  answers,
  click,
  control,
  mount,
  page,
  serve,
  setUp,
} from '~/modules/loyalty/__tests__/loyaltyHarness';
import { inventory, move, PRODUCT_ID, resetStock, serveUnits } from './stockHarness';

const Nothing = () => null;

/** A shop whose UI draws its counter sales, so a move of one can open it. */
const SHOP_CONFIG = {
  name: 'shop',
  path: 'shop',
  recordTypes: [
    {
      contentType: 'shop:counter_sale',
      title: 'Counter sale',
      icon: Nothing,
      Title: Nothing,
      Detail: Nothing,
      detailPath: (id: string) => `/shop/sales/${id}`,
    },
  ],
};

vi.mock('~/modules/auth/session', async () => {
  const { SESSION } = await import('~/modules/loyalty/__tests__/loyaltyHarness');

  return { useCan: () => () => true, useSession: () => SESSION };
});

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async () => ({ CONFIG: SHOP_CONFIG }),
}));

beforeAll(() => setUp(import('../StockTab')), 30_000);

afterEach(resetStock);

it('opens the record a move’s document is, by its title in the plugin', async () => {
  const { StockTab } = await import('../StockTab');
  const open = vi.fn<(record: { contentType: string; contentId: string }) => void>();

  serve();
  serveUnits();
  answers.set('GET /plugins', () => ({
    data: [
      {
        name: 'shop',
        manifest: {
          title: 'Shop',
          ui: { remote: 'shop_ui', entry: 'http://plugins.test/shop_ui.js' },
        },
        installation: { status: 'active' },
      },
    ],
  }));
  answers.set('GET /product-inventories', () => ({ data: [inventory({ remainder: 1 })] }));
  answers.set('GET /stock-moves/balances', () => ({ data: [] }));
  answers.set('GET /stock-moves', () =>
    page([move({ source: 'shop', docType: 'counterSale', docId: 'sale-0000000077', count: -1 })]),
  );

  await mount(
    '/products',
    'Shop · Counter sale',
    createElement(
      RecordOpenerProvider,
      { open, openNew: () => undefined, current: null, dismiss: () => undefined },
      createElement(StockTab, { productId: PRODUCT_ID }),
    ),
  );
  // The row reads the same before the plugin's config loads; only then is it a button.
  await vi.waitFor(() => expect(control('Counter sale')).toBeDefined());
  await click(control('Counter sale'));

  expect(open).toHaveBeenCalledWith({
    contentType: 'shop:counter_sale',
    contentId: 'sale-0000000077',
  });
});
