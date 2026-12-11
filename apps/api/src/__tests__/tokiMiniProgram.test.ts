import { sql } from 'drizzle-orm';
import { gatewayOf, openGateway } from '~/modules/integrations/registry';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { callbackSignature } from '~/modules/payments/invoiceState';
import { adminDb, useTestDatabase } from './db';
import { fakeGateway, tugrugInvoice as invoice, urlOf } from './fakeGateway';
import { settle } from './settle';
import { useTwoOrgs } from './support';

/** Toki's sandbox mini program saying a payment completed, with what else it names. */
const completed = (data: Record<string, unknown>) =>
  fakeGateway([
    ['/transaction-status', { statusCode: 200, data: { status: 'COMPLETED', ...data } }],
  ]);

/** Toki's third-party API: its login, and each payment's status by the id it is asked with. */
const thirdParty = (statuses: Record<string, Record<string, unknown>>) =>
  fakeGateway([
    ['/auth/token', { code: 200, data: { accessToken: 'login-token' } }],
    ...Object.entries(statuses).map(([id, data]): [string, unknown] => [
      `/payment-request/status?requestId=${id}`,
      { code: 200, data },
    ]),
  ]);

/** What Toki answers for a real Toki-app payment, as it would for this ₮1,500 one. */
const paid = {
  status: 'COMPLETED',
  transNumber: '173878246',
  fee: 75,
  merchantId: 'm',
  amount: 1500,
};

describe('Toki mini program', () => {
  it('Toki without QR credentials gives only the mini program, settled from its callback', async () => {
    const gateway = fakeGateway([
      [
        '/jump/v1/shoppy/transaction-status?transRequestId=trq-1',
        { statusCode: 200, data: { status: 'COMPLETED' } },
      ],
    ]);

    const { payments, client } = openGateway(
      'toki',
      { merchantId: 'm', sandbox: true },
      { fetch: gateway.fetch, cacheKey: 'toki-mini-test' },
    );

    await gatewayOf('toki').verify(client);
    const created = await payments.createInvoice(client, invoice);

    expect(gateway.calls).toHaveLength(0);
    expect(created).toMatchObject({
      gatewayInvoiceId: 'inv1',
      payment: {
        qrText: null,
        inApp: {
          app: 'toki',
          data: {
            merchantId: 'm',
            amount: 1500,
            orderId: 'inv1',
            callbackUrl: invoice.callbackUrl,
          },
        },
      },
    });

    const posted = { orderID: 'inv1', transRequestId: 'trq-1', token: 'payer-token', amount: 1500 };
    const forThis = { invoiceId: 'inv1', amount: 150_000 };

    // Another order's or amount's payment brings nothing for this invoice.
    expect(payments.callback?.({ ...posted, orderID: 'inv2' }, forThis)).toBeNull();
    expect(payments.callback?.({ ...posted, amount: 1 }, forThis)).toBeNull();
    expect(payments.callback?.({ status: 'x' }, forThis)).toBeNull();

    const brought = payments.callback?.(posted, forThis);
    const unpaid = { gatewayInvoiceId: 'inv1', amount: 150_000, state: created.state ?? {} };

    expect(await payments.check(client, unpaid)).toMatchObject({ paid: false });
    expect(gateway.calls).toHaveLength(0);

    expect(
      await payments.check(client, { ...unpaid, state: { ...created.state, ...brought } }),
    ).toEqual({
      paid: true,
      paidAmount: 150_000,
      paymentId: 'trq-1',
    });

    const call = gateway.calls.at(-1);

    expect(call?.url).toContain('https://staging-apps.toki.mn/');
    expect(call?.auth).toBe('bearer payer-token');

    await payments.cancel(client, unpaid);
    expect(gateway.calls).toHaveLength(1);
  });

  it('Toki refuses a completed sandbox payment Toki says was for another order or amount', async () => {
    const state = { tokiOrderId: 'inv1', tokiTransRequestId: 'trq-1', tokiPayerToken: 't' };

    for (const data of [{ orderId: 'inv2' }, { amount: 99 }, { merchantId: 'other' }]) {
      const { payments, client } = openGateway(
        'toki',
        { merchantId: 'm', sandbox: true },
        { fetch: completed(data).fetch, cacheKey: 'toki-mini-mismatch' },
      );

      await expect(
        payments.check(client, { gatewayInvoiceId: 'inv1', amount: 150_000, state }),
      ).rejects.toThrow(/another order|amount|merchant/);
    }
  });

  it('Toki still finds a paid QR when Toki rejects the mini-program payment', async () => {
    const state = {
      tokiOrderId: 'inv1',
      tokiRequestId: 'req-1',
      tokiTransactionId: 'qr-1',
      tokiTransRequestId: 'trq-1',
      tokiPayerToken: 't',
    };

    const check = (qrStatus: string) => {
      const { payments, client } = openGateway(
        'toki',
        { merchantId: 'm', username: 'u', password: 'p', sandbox: true },
        {
          fetch: fakeGateway([
            ['/auth/token', { code: 200, data: { accessToken: 'qr-token' } }],
            ['/transaction-status', { statusCode: 401, message: 'Invalid token provided' }],
            ['/payment-request/status', { code: 200, data: { status: qrStatus } }],
          ]).fetch,
          cacheKey: 'toki-rejected-mini-program',
        },
      );

      return payments.check(client, { gatewayInvoiceId: 'req-1', amount: 150_000, state });
    };

    expect(await check('APPROVED')).toEqual({ paid: true, paidAmount: 150_000, paymentId: 'qr-1' });

    // With the QR unpaid too, the check fails with Toki's reason, as before.
    await expect(check('PENDING')).rejects.toThrow(/Invalid token provided/);
  });

  it('Toki in production needs the username and password, which confirm every payment', async () => {
    // A connection saved without them still opens, so they can be added to it.
    const { payments, client } = openGateway('toki', { merchantId: 'm' });

    await expect(gatewayOf('toki').verify(client)).rejects.toThrow(/username and password/);
    await expect(payments.createInvoice(client, invoice)).rejects.toThrow(/username and password/);

    expect(() => openGateway('toki', { merchantId: 'm', username: 'u' })).toThrow(
      /username and password/,
    );

    const sandbox = openGateway('toki', { merchantId: 'm', sandbox: true });

    await expect(gatewayOf('toki').verify(sandbox.client)).resolves.toBeUndefined();
  });

  it('Toki in production asks its third-party API, with its login, whether a Toki-app payment was paid', async () => {
    const gateway = thirdParty({
      'trq-1': paid,
      'txn-1': paid,
      'trq-approved': { ...paid, status: 'APPROVED' },
      'trq-pending': { status: 'PENDING' },
      'trq-other-shop': { ...paid, merchantId: 'other' },
      'trq-other-amount': { ...paid, amount: 99 },
      'trq-no-number': { ...paid, transNumber: null },
      'trq-own-order': { ...paid, traceOrderId: 'inv1' },
      'trq-other-order': { ...paid, traceOrderId: 'inv2' },
    });

    const { payments, client } = openGateway(
      'toki',
      { merchantId: 'm', username: 'u', password: 'p' },
      { fetch: gateway.fetch, cacheKey: 'toki-production-mini' },
    );

    // A callback without the payer token, which production doesn't use, still brings the payment.
    expect(
      payments.callback?.(
        { orderID: 'inv1', transRequestId: 'trq-1', amount: 1500 },
        { invoiceId: 'inv1', amount: 150_000 },
      ),
    ).toEqual({ tokiTransRequestId: 'trq-1' });

    const check = (tokiTransRequestId: string) =>
      payments.check(client, {
        gatewayInvoiceId: 'inv1',
        amount: 150_000,
        state: { tokiOrderId: 'inv1', tokiTransRequestId },
      });

    // Settled by Toki's transNumber, whichever of the payment's ids came in: core settles a
    // payment id once, so one payment pays one invoice.
    expect(await check('trq-1')).toEqual({
      paid: true,
      paidAmount: 150_000,
      paymentId: '173878246',
    });
    expect(await check('txn-1')).toEqual({
      paid: true,
      paidAmount: 150_000,
      paymentId: '173878246',
    });
    expect(await check('trq-approved')).toMatchObject({ paid: true });
    expect(await check('trq-own-order')).toMatchObject({ paid: true });
    expect(await check('trq-pending')).toMatchObject({ paid: false });

    const asked = gateway.calls.find((call) => call.url.includes('requestId=trq-1'));

    expect(asked?.method).toBe('GET');
    expect(asked?.url).toContain(
      'https://ms-api.toki.mn/third-party-service/v1/payment-request/status',
    );
    expect(asked?.auth).toBe('Bearer login-token');
    expect(gateway.calls.some((call) => call.url.includes('/jump/'))).toBe(false);

    await expect(check('trq-other-shop')).rejects.toThrow(/merchant/);
    await expect(check('trq-other-amount')).rejects.toThrow(/amount/);
    await expect(check('trq-no-number')).rejects.toThrow(/transNumber/);
    await expect(check('trq-other-order')).rejects.toThrow(/another order/);
  });

  it("Toki settles a paid QR by its transNumber, and refuses its ids as another invoice's Toki-app payment", async () => {
    // A QR payment request names the order it was made for.
    const qrPayment = { ...paid, status: 'APPROVED', transNumber: 'N9', traceOrderId: 'inv1' };

    const { payments, client } = openGateway(
      'toki',
      { merchantId: 'm', username: 'u', password: 'p' },
      {
        fetch: thirdParty({ 'qr-1': qrPayment, 'req-1': qrPayment }).fetch,
        cacheKey: 'toki-qr-number',
      },
    );

    expect(
      await payments.check(client, {
        gatewayInvoiceId: 'req-1',
        amount: 150_000,
        state: { tokiOrderId: 'inv1', tokiRequestId: 'req-1', tokiTransactionId: 'qr-1' },
      }),
    ).toEqual({ paid: true, paidAmount: 150_000, paymentId: 'N9' });

    // Its ids sent as another invoice's Toki-app payment, however that QR was settled.
    for (const id of ['req-1', 'qr-1'])
      await expect(
        payments.check(client, {
          gatewayInvoiceId: 'inv2',
          amount: 150_000,
          state: { tokiOrderId: 'inv2', tokiTransRequestId: id },
        }),
      ).rejects.toThrow(/another order/);
  });
});

/** A ₮1,500 order's invoice. */
const order = (id: string) => ({
  amount: 150_000,
  currency: 'MNT',
  description: `Order #${id}`,
  referenceType: 'order',
  referenceId: id,
});

describe('Toki mini program through core', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  /** Whether a payment by the payer token `later` has completed at Toki yet. */
  let laterDone = false;

  /** Toki's sandbox mini program: a payment completes once its payer token is `good` (or `later`, once `laterDone`). */
  beforeAll(() => {
    const realFetch = globalThis.fetch;

    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
      if (!urlOf(input).startsWith('https://staging-apps.toki.mn/')) return realFetch(input, init);

      const payer = new Headers(init?.headers).get('authorization');
      const done = payer === 'bearer good' || (payer === 'bearer later' && laterDone);

      return Promise.resolve(
        new Response(
          JSON.stringify({
            statusCode: 200,
            data: { status: done ? 'COMPLETED' : 'PENDING' },
          }),
          { status: 200 },
        ),
      );
    });
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  /** Toki posting a payment to the invoice's callback address. */
  const callback = (id: string, token: string, transRequestId = 'trq-1') =>
    fetch(t.url(`/core/v1/payments/callback/${id}/${callbackSignature(id)}`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderID: id, transRequestId, token, amount: 1500 }),
    });

  it('gives the shop page what Toki’s buy() takes, and settles the invoice from Toki’s callback once', async () => {
    await t.owner().integrations.connect({
      name: 'Toki',
      key: 'toki',
      keys: { merchantId: 'm', sandbox: true },
    });

    const first = await t.hr().payments.createInvoice(order('t1'));

    expect(first.payment).toMatchObject({
      qrText: null,
      inApp: { app: 'toki', data: { merchantId: 'm', amount: 1500, orderId: first.id } },
    });

    // Not completed at Toki: the invoice waits.
    await callback(first.id, 'not-yet');
    expect((await t.hr().payments.getInvoice({ id: first.id })).status).toBe('pending');

    await callback(first.id, 'good');
    expect((await t.hr().payments.getInvoice({ id: first.id })).status).toBe('paid');

    // The same Toki payment, replayed to another order, doesn't pay it.
    const second = await t.hr().payments.createInvoice(order('t2'));

    await callback(second.id, 'good');
    expect((await t.hr().payments.getInvoice({ id: second.id })).status).toBe('pending');

    // The payer token is the invoice's own: never shown.
    expect(JSON.stringify(await t.hr().payments.getInvoice({ id: first.id }))).not.toContain(
      'good',
    );
  });

  it('keeps what Toki posted for a cancelled invoice, and asks Toki again until it confirms', async () => {
    const late = await t.hr().payments.createInvoice(order('t3'));

    expect((await t.hr().payments.cancelInvoice({ id: late.id })).status).toBe('cancelled');

    // Toki posts the payment before it completes on Toki's side: still cancelled.
    expect((await callback(late.id, 'later', 'trq-3')).status).toBe(200);
    expect((await t.hr().payments.getInvoice({ id: late.id })).status).toBe('cancelled');

    // It completes, and Toki calls no more: the late check that callback queued
    // asks Toki with what the callback brought, and records the payment.
    laterDone = true;
    await adminDb().execute(sql`
      update core_queue.job set start_after = now()
      where name = 'payment.check' and data->'payload'->>'invoiceId' = ${late.id}
    `);
    await settle();

    expect((await t.hr().payments.getInvoice({ id: late.id })).status).toBe('paid');
  });
});
