import { describe, expect, it } from 'vite-plus/test';
import { openGateway } from '~/modules/integrations/registry';
import { fakeGateway, refusal } from './fakeGateway';

const yen = {
  invoiceId: 'inv9',
  amount: 500,
  currency: 'JPY',
  description: 'y'.repeat(200),
  callbackUrl: 'https://erxes.test/cb/inv9/s',
  returnUrl: 'https://erxes.test/cb/inv9/s/return',
  payerEmail: 'payer@acme.jp',
};

const captured = (status: string, value: string, currency = 'JPY') => ({
  id: 'O-1',
  status: 'COMPLETED',
  purchase_units: [
    {
      payments: { captures: [{ id: 'CAP-1', status, amount: { value, currency_code: currency } }] },
    },
  ],
});

let connections = 0;

const connect = (routes: [string, unknown, number?][]) => {
  const gateway = fakeGateway([['/v1/oauth2/token', { access_token: 'pp' }], ...routes]);

  const { payments, client } = openGateway(
    'paypal',
    { clientId: 'c', clientSecret: 's' },
    { fetch: gateway.fetch, cacheKey: `paypal-${++connections}` },
  );

  const check = (amount = 500) =>
    payments.check(client, { gatewayInvoiceId: 'O-1', amount, state: {} });

  return { gateway, payments, client, check };
};

describe('PayPal driver', () => {
  it('opens a pay-now order in the invoice’s currency once per invoice, and sends the payer to approve it', async () => {
    const { gateway, payments, client } = connect([
      [
        'POST /v2/checkout/orders',
        {
          id: 'O-1',
          status: 'PAYER_ACTION_REQUIRED',
          links: [
            { rel: 'self', href: 'https://api-m.paypal.com/v2/checkout/orders/O-1' },
            { rel: 'approve', href: 'https://paypal.test/approve' },
          ],
        },
      ],
    ]);

    const created = await payments.createInvoice(client, yen);

    expect(created).toMatchObject({
      gatewayInvoiceId: 'O-1',
      payment: {
        shortUrl: 'https://paypal.test/approve',
        links: [{ name: 'PayPal', logo: null, link: 'https://paypal.test/approve' }],
      },
      state: { paypalCurrency: 'JPY' },
    });

    const order = gateway.calls[1];

    expect(order?.headers.get('paypal-request-id')).toBe('create-inv9');
    expect(gateway.sent('/v2/checkout/orders')).toEqual({
      intent: 'CAPTURE',
      purchase_units: [
        {
          custom_id: 'inv9',
          description: 'y'.repeat(127),
          amount: { currency_code: 'JPY', value: '500' },
        },
      ],
      payment_source: {
        paypal: {
          experience_context: {
            user_action: 'PAY_NOW',
            return_url: yen.returnUrl,
            cancel_url: yen.returnUrl,
          },
          email_address: 'payer@acme.jp',
        },
      },
    });
  });

  it('fails with a GatewayError when PayPal gives no page to approve or an unreadable order', async () => {
    const { payments, client } = connect([
      [
        'POST /v2/checkout/orders',
        { id: 'O-1', status: 'CREATED', links: [{ rel: 'self', href: 'x' }] },
      ],
      ['GET /v2/checkout/orders/O-1', { status: 'APPROVED' }],
    ]);

    await refusal(payments.createInvoice(client, yen));
    expect(
      (await refusal(payments.check(client, { gatewayInvoiceId: 'O-1', amount: 500, state: {} })))
        .message,
    ).toBe('PayPal gave an unreadable order');
  });

  it('captures an approved order once, and pays only a completed capture of the whole amount', async () => {
    const approved = connect([
      ['/capture', captured('COMPLETED', '500')],
      ['GET /v2/checkout/orders/O-1', { id: 'O-1', status: 'APPROVED' }],
    ]);

    expect(await approved.check()).toEqual({ paid: true, paidAmount: 500, paymentId: 'CAP-1' });

    const capture = approved.gateway.calls.at(-1);

    expect([capture?.method, capture?.url, capture?.body]).toEqual([
      'POST',
      'https://api-m.paypal.com/v2/checkout/orders/O-1/capture',
      '{}',
    ]);
    expect(capture?.headers.get('paypal-request-id')).toBe('capture-O-1');

    const completed = connect([['GET /v2/checkout/orders/O-1', captured('COMPLETED', '500')]]);

    expect(await completed.check()).toEqual({ paid: true, paidAmount: 500, paymentId: 'CAP-1' });
    expect(completed.gateway.calls.map((call) => call.method)).toEqual(['POST', 'GET']);

    const short = connect([['GET /v2/checkout/orders/O-1', captured('COMPLETED', '400')]]);

    expect(await short.check()).toEqual({ paid: false, paidAmount: 400, paymentId: 'CAP-1' });
  });

  it('never captures the approved order of a cancelled invoice, but finds a payment already taken', async () => {
    const cancelled = { gatewayInvoiceId: 'O-1', amount: 500, state: {}, cancelled: true };

    const approved = connect([
      ['/capture', captured('COMPLETED', '500')],
      ['GET /v2/checkout/orders/O-1', { id: 'O-1', status: 'APPROVED' }],
    ]);

    expect(await approved.payments.check(approved.client, cancelled)).toEqual({
      paid: false,
      paidAmount: 0,
      paymentId: null,
    });
    expect(approved.gateway.calls.some((call) => call.url.endsWith('/capture'))).toBe(false);

    const completed = connect([['GET /v2/checkout/orders/O-1', captured('COMPLETED', '500')]]);

    expect(await completed.payments.check(completed.client, cancelled)).toEqual({
      paid: true,
      paidAmount: 500,
      paymentId: 'CAP-1',
    });
  });

  it('reads an order without a completed capture as unpaid', async () => {
    const unpaid = { paid: false, paidAmount: 0, paymentId: null };

    for (const order of [
      { id: 'O-1', status: 'CREATED' },
      { id: 'O-1', status: 'CREATED', purchase_units: [] },
      { id: 'O-1', status: 'CREATED', purchase_units: [{}] },
      { id: 'O-1', status: 'CREATED', purchase_units: [{ payments: {} }] },
      captured('PENDING', '500'),
    ])
      expect(await connect([['GET /v2/checkout/orders/O-1', order]]).check()).toEqual(unpaid);
  });

  it('refunds part of a capture in the invoice’s currency with a note PayPal takes', async () => {
    const { gateway, payments, client } = connect([
      [
        'POST /v2/payments/captures/CAP-1/refund',
        { id: 'R-1', status: 'COMPLETED', amount: { value: '2.50', currency_code: 'EUR' } },
      ],
      ['/refund', { status: 'PENDING' }],
    ]);

    expect(
      await payments.refund(client, {
        paymentId: 'CAP-1',
        amount: 250,
        note: 'n'.repeat(300),
        state: { paypalCurrency: 'EUR' },
      }),
    ).toEqual({ refundId: 'R-1' });
    expect(gateway.sent('/refund')).toEqual({
      amount: { currency_code: 'EUR', value: '2.50' },
      note_to_payer: 'n'.repeat(255),
    });

    const failed = await refusal(
      payments.refund(client, {
        paymentId: 'CAP-2',
        amount: 250,
        note: '',
        state: { paypalCurrency: 'EUR' },
      }),
    );

    expect(failed.message).toBe('PayPal gave no refund');
  });

  it('refuses a refund PayPal failed, cancelled or made for another amount, and keys a retry to the same request', async () => {
    const refund = {
      paymentId: 'CAP-1',
      amount: 250,
      note: '',
      state: { paypalCurrency: 'EUR' },
      requestId: 'inv9:order:return',
    };

    for (const answer of [
      { id: 'R-1', status: 'FAILED', amount: { value: '2.50', currency_code: 'EUR' } },
      { id: 'R-1', status: 'CANCELLED', amount: { value: '2.50', currency_code: 'EUR' } },
      { id: 'R-1', status: 'COMPLETED', amount: { value: '1.00', currency_code: 'EUR' } },
      { id: 'R-1', status: 'COMPLETED' },
    ]) {
      const { payments, client } = connect([['/refund', answer]]);

      await refusal(payments.refund(client, refund));
    }

    const { gateway, payments, client } = connect([
      [
        '/refund',
        { id: 'R-1', status: 'PENDING', amount: { value: '2.50', currency_code: 'EUR' } },
      ],
    ]);

    await payments.refund(client, refund);
    await payments.refund(client, refund);
    await payments.refund(client, { ...refund, requestId: 'inv9:order:return-2' });

    const keys = gateway.calls
      .filter((call) => call.url.includes('/refund'))
      .map((call) => call.headers.get('paypal-request-id'));

    expect(keys).toHaveLength(3);
    expect(keys[0]).toMatch(/^refund-[0-9a-f]{31}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('leaves a refund PayPal has not finished pending, and reads how it ended', async () => {
    const amount = { value: '2.50', currency_code: 'EUR' };

    const { gateway, payments, client } = connect([
      ['POST /v2/payments/captures/CAP-1/refund', { id: 'R-1', status: 'PENDING', amount }],
      ['GET /v2/payments/refunds/R-1', { id: 'R-1', status: 'COMPLETED', amount }],
      ['GET /v2/payments/refunds/R-2', { id: 'R-2', status: 'PENDING', amount }],
      ['GET /v2/payments/refunds/R-3', { id: 'R-3', status: 'FAILED', amount }],
      ['GET /v2/payments/refunds/R-4', { id: 'R-4', status: 'CANCELLED', amount }],
    ]);

    expect(
      await payments.refund(client, {
        paymentId: 'CAP-1',
        amount: 250,
        note: '',
        state: { paypalCurrency: 'EUR' },
      }),
    ).toEqual({ refundId: 'R-1', pending: true });
    expect(
      await Promise.all(
        ['R-1', 'R-2', 'R-3', 'R-4'].map(async (id) => payments.refundStatus?.(client, id)),
      ),
    ).toEqual(['succeeded', 'pending', 'failed', 'failed']);
    expect(gateway.calls.filter((call) => call.url.includes('/refunds/'))).toHaveLength(4);
  });

  it('answers a refusal as a GatewayError naming PayPal and the status', async () => {
    const { payments, client } = connect([['POST /v2/checkout/orders', { name: 'INVALID' }, 422]]);
    const { status, message } = await refusal(payments.createInvoice(client, yen));

    expect(status).toBe(422);
    expect(message).toMatch(/^PayPal \/v2\/checkout\/orders answered 422/);
  });
});
