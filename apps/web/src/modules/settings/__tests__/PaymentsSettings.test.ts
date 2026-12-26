// @vitest-environment happy-dom
import type {
  EbarimtReceipt,
  EbarimtReceiptDetail,
  Integration,
  Invoice,
  PaymentGateway,
  Refund,
} from '@erxes/core-contract';
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { renderSettings, setUpSettings, unmount } from './settingsHarness';

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async (id: string) => ({
    CONFIG: (await import('./settingsHarness')).CONFIGS[id],
  }),
}));

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({ organization: { country: 'MN', currency: 'MNT' } }),
}));

const CREATED = '2026-11-20T08:00:00.000Z';

const GATEWAY = {
  id: 'gateway-1',
  key: 'test',
  name: 'Test gateway',
  status: 'active',
  ownerId: null,
  createdAt: CREATED,
  settings: {},
  integrationName: 'Test',
  pays: 'test',
} satisfies PaymentGateway;

const SHOP = {
  ...GATEWAY,
  id: 'gateway-2',
  key: 'qpay',
  name: 'QPay shop',
  integrationName: 'QPay',
  pays: 'bank-qr',
} satisfies PaymentGateway;

const TEST_INTEGRATION = {
  key: 'test',
  plugin: null,
  connection: null,
  name: 'Test',
  summary: 'Pays at once, for trying payments out.',
  category: 'payments',
  countries: [],
  permission: 'integrations.manage',
  scopes: ['org'],
  dashboard: null,
  keyed: true,
  fields: [],
  payments: { currencies: ['MNT'], refunds: 'full', pays: 'at once' },
  sms: false,
  oauth: null,
  status: { state: 'connected', count: 1 },
  actions: [],
} satisfies Integration;

const INVOICE = {
  id: 'invoice-1',
  gatewayId: GATEWAY.id,
  method: 'gateway',
  source: 'core',
  amount: 150_000,
  currency: 'MNT',
  description: 'Order R1',
  referenceType: 'order',
  referenceId: 'R1',
  status: 'paid',
  metadata: {},
  lines: [],
  taxBuyer: null,
  taxReceipt: true,
  paidAmount: 150_000,
  refundedAmount: 0,
  payment: {
    qrText: null,
    qrImage: null,
    shortUrl: null,
    links: [],
    inApp: null,
    bankTransfer: null,
  },
  expiresAt: CREATED,
  paidAt: CREATED,
  createdAt: CREATED,
  gatewayKind: 'test',
  refundable: { amount: 0, gateway: 'full' },
  ebarimtId: null,
  methodSplit: null,
  pointsAmount: null,
  referenceNumber: null,
} satisfies Invoice;

/** A sale loyalty points paid MNT 500.00 of; the gateway took the rest. */
const POINTS_INVOICE = {
  ...INVOICE,
  id: 'invoice-2',
  description: 'Order R2',
  referenceId: 'R2',
  pointsAmount: 50_000,
  refundedAmount: 30_000,
} satisfies Invoice;

/** Money and points given back for it. */
const POINTS_REFUND = {
  id: 'refund-1',
  invoiceId: POINTS_INVOICE.id,
  amount: 10_000,
  pointsAmount: 20_000,
  reason: 'Returned a shirt',
  method: 'manual',
  gatewayRefundId: null,
  status: 'succeeded',
  error: null,
  requestedByType: 'plugin',
  requestedBy: 'sales',
  createdAt: CREATED,
} satisfies Refund;

const RECEIPT = {
  id: 'receipt-1',
  invoiceId: INVOICE.id,
  settingsId: 'config-1',
  kind: 'put',
  status: 'failed',
  previousId: null,
  buyerType: 'B2C_RECEIPT',
  customerTin: null,
  customerName: null,
  consumerNo: null,
  totalAmount: 150_000,
  totalVat: 0,
  totalCityTax: 0,
  billId: null,
  billDate: null,
  qrData: null,
  error: 'PosAPI is unreachable',
  inactiveAt: null,
  createdAt: CREATED,
  updatedAt: CREATED,
  source: 'core',
  referenceType: 'order',
  referenceId: 'R1',
  referenceNumber: null,
  currency: 'MNT',
  recorded: false,
} satisfies EbarimtReceipt;

const PAGE_INFO = {
  hasNextPage: false,
  hasPreviousPage: false,
  startCursor: null,
  endCursor: null,
};

let defaultGatewayId: string | null = null;

const answers: Record<string, (request: Request) => Promise<unknown>> = {
  '/core/v1/payments/gateways': async () => ({ data: [GATEWAY, SHOP] }),
  '/core/v1/payments/settings': async (request) => {
    if (request.method === 'PUT') {
      ({ defaultGatewayId } = z
        .object({ defaultGatewayId: z.string().nullable() })
        .parse(await request.json()));
    }

    return { defaultGatewayId };
  },
  '/core/v1/payments/invoices': async () => ({
    data: [INVOICE, POINTS_INVOICE],
    pageInfo: PAGE_INFO,
  }),
  [`/core/v1/payments/invoices/${INVOICE.id}`]: async () => INVOICE,
  [`/core/v1/payments/invoices/${POINTS_INVOICE.id}`]: async () => POINTS_INVOICE,
  [`/core/v1/payments/invoices/${INVOICE.id}/refunds`]: async () => ({ data: [] }),
  [`/core/v1/payments/invoices/${POINTS_INVOICE.id}/refunds`]: async () => ({
    data: [POINTS_REFUND],
  }),
  '/core/v1/ebarimt/receipts': async () => ({ data: [RECEIPT], pageInfo: PAGE_INFO }),
  [`/core/v1/ebarimt/receipts/${RECEIPT.id}`]: async () =>
    ({
      ...RECEIPT,
      lines: [
        {
          name: 'P1 - Phone',
          barCode: '4800000000001',
          measureUnit: 'ш',
          qty: 3,
          unitPrice: 50_000,
          totalVat: 0,
          totalCityTax: 0,
          totalAmount: 150_000,
        },
      ],
      payments: [{ code: 'PAYMENT_CARD', paidAmount: 150_000 }],
      configName: 'Main shop',
      linked: [],
    }) satisfies EbarimtReceiptDetail,
  '/core/v1/integrations': async () => ({ data: [TEST_INTEGRATION] }),
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', async (request: Request) => {
    const answer = answers[new URL(request.url).pathname];

    if (!answer) throw new Error('offline');

    return Response.json(await answer(request));
  });
});

afterEach(unmount);

/** The gateway's row in the list, by its connection name. */
const rowOf = (container: Element, name: string) =>
  [...container.querySelectorAll('li')].find((row) => row.textContent?.includes(name));

const invoiceDialog = (description = 'Order R1') =>
  [...document.querySelectorAll('[role="dialog"]')].find((dialog) =>
    dialog.textContent?.includes(description),
  );

describe('Settings › Payments', () => {
  it('lists the gateways with the default marked, moves it, and opens an invoice', async () => {
    const container = await renderSettings('/settings/payments', 'Order R1');

    // None picked: the oldest one that's on takes the invoices.
    await vi.waitFor(() =>
      expect(rowOf(container, 'Test gateway')?.textContent).toContain('Default'),
    );
    expect(rowOf(container, 'QPay shop')?.textContent).toContain('QPay');

    const makeDefault = [...(rowOf(container, 'QPay shop')?.querySelectorAll('button') ?? [])].find(
      (button) => button.textContent === 'Make default',
    );

    await act(async () => makeDefault?.click());
    await vi.waitFor(() => expect(rowOf(container, 'QPay shop')?.textContent).toContain('Default'));
    expect(defaultGatewayId).toBe(SHOP.id);
    expect(rowOf(container, 'Test gateway')?.textContent).toContain('Make default');

    const row = [...container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Order R1'),
    );

    await act(async () => row?.click());
    await vi.waitFor(() => expect(invoiceDialog()?.textContent).toContain('Failed'));
    expect(invoiceDialog()?.textContent).not.toContain('Paid in points');

    // A receipt opens in full: its lines, payments and config.
    const receipt = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Show the receipt"]',
    );

    await act(async () => receipt?.click());

    const receiptDialog = () => invoiceDialog('P1 - Phone');

    await vi.waitFor(() => expect(receiptDialog()?.textContent).toContain('Main shop'));
    expect(receiptDialog()?.textContent).toContain('4800000000001');
    expect(receiptDialog()?.textContent).toContain('Card');
    expect(receiptDialog()?.textContent).toContain('PosAPI is unreachable');
  });

  it('shows what loyalty points paid of an invoice, and gave back in a refund', async () => {
    const container = await renderSettings('/settings/payments', 'Order R2');

    const row = [...container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Order R2'),
    );

    await act(async () => row?.click());
    // Intl puts a no-break space between the currency and the amount.
    await vi.waitFor(() =>
      expect(invoiceDialog('Order R2')?.textContent).toMatch(/Paid in pointsMNT\s500\.00/),
    );
    await vi.waitFor(() =>
      expect(invoiceDialog('Order R2')?.textContent).toMatch(
        /MNT\s100\.00\+ MNT\s200\.00 in points/,
      ),
    );
  });
});
