import { paymentInvoices } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { test as testGateway } from '~/modules/integrations/gateways/test';
import { adminDb, useTestDatabase } from './db';
import { useTwoOrgs } from './support';

/** A sale for order `id`. */
const sale = (id: string, amount: number) => ({
  amount,
  description: `Order #${id}`,
  referenceType: 'order',
  referenceId: id,
});

/** What the test gateway is asked: the money of an invoice or of a refund. */
const gatewayAsked = (call: 'createInvoice' | 'refund') => {
  const { payments } = testGateway;

  if (!payments) throw new Error('The test gateway takes payments');

  return vi.spyOn(payments, call);
};

/**
 * Sales loyalty points paid part or all of: the plugin spent the points first, payments keeps
 * the money they paid (`pointsAmount`) and never calls loyalty.
 */
describe('payments paid with loyalty points', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  beforeAll(async () => {
    await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} });
  });

  /** The `core.payment.*` events of a type for the invoice, newest first. */
  const eventsOf = async (type: string, invoiceId: string) =>
    (await t.owner().events.list({ type })).data
      .map((event) => event.payload)
      .filter((payload) => payload.invoiceId === invoiceId);

  it('records a sale points paid part of, and one they paid all of as method points', async () => {
    const part = await t.hr().payments.recordPayment({
      ...sale('r1', 10_000),
      method: 'cash',
      pointsAmount: 3_000,
    });

    expect(part).toMatchObject({
      status: 'paid',
      method: 'cash',
      amount: 10_000,
      pointsAmount: 3_000,
      paidAmount: 10_000,
      refundable: { amount: 7_000 },
    });

    const all = await t.hr().payments.recordPayment({
      ...sale('r2', 5_000),
      method: 'points',
      pointsAmount: 5_000,
    });

    expect(all).toMatchObject({ method: 'points', pointsAmount: 5_000, paidAmount: 5_000 });
    expect(all.refundable.amount).toBe(0);
    expect(await eventsOf('core.payment.paid', part.id)).toMatchObject([
      { method: 'cash', amount: 10_000, paidAmount: 10_000 },
    ]);

    // Method `points` is for points paying all of it, and only then.
    await expect(
      t
        .hr()
        .payments.recordPayment({ ...sale('r3', 5_000), method: 'points', pointsAmount: 4_000 }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_INPUT' });
    await expect(
      t.hr().payments.recordPayment({ ...sale('r4', 5_000), method: 'cash', pointsAmount: 5_000 }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_INPUT' });

    const audit = await t.owner().audit.list({ action: 'payment.recorded' });

    expect(audit.data.find((entry) => entry.targetId === part.id)?.metadata).toMatchObject({
      amount: 10_000,
      pointsAmount: 3_000,
    });
  });

  it('checks a split against the money: the amount less what points paid', async () => {
    const split = [
      { method: 'cash' as const, amount: 4_000 },
      { method: 'card' as const, amount: 3_000 },
    ];

    const input = { ...sale('s1', 10_000), method: 'cash' as const, pointsAmount: 3_000 };

    await expect(
      t.hr().payments.recordPayment({
        ...input,
        split: [
          { method: 'cash', amount: 6_000 },
          { method: 'card', amount: 4_000 },
        ],
      }),
    ).rejects.toMatchObject({ status: 400, code: 'SPLIT_MISMATCH' });
    expect(await t.hr().payments.recordPayment({ ...input, split })).toMatchObject({
      methodSplit: split,
      pointsAmount: 3_000,
      paidAmount: 10_000,
    });
    // Points paying all of it leave nothing to split.
    await expect(
      t.hr().payments.recordPayment({
        ...sale('s2', 7_000),
        method: 'points',
        pointsAmount: 7_000,
        split,
      }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_INPUT' });
  });

  it('bills the gateway for what points did not pay, and counts them in what was paid', async () => {
    const opened = gatewayAsked('createInvoice');

    await expect(
      t.hr().payments.createInvoice({ ...sale('g0', 10_000), pointsAmount: 10_000 }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_INPUT' });

    const invoice = await t.hr().payments.createInvoice({
      ...sale('g1', 10_000),
      pointsAmount: 4_000,
    });

    expect(invoice).toMatchObject({ status: 'pending', method: 'gateway', pointsAmount: 4_000 });
    expect(opened).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ invoiceId: invoice.id, amount: 6_000 }),
    );
    opened.mockRestore();

    // The test gateway answers that it took what it was asked for: 6,000, with 4,000 of points.
    expect(await t.owner().payments.payTestInvoice({ id: invoice.id })).toMatchObject({
      status: 'paid',
      paidAmount: 10_000,
      refundable: { amount: 6_000, gateway: 'partial' },
    });
    expect(await eventsOf('core.payment.paid', invoice.id)).toMatchObject([
      { paidAmount: 10_000, pointsAmount: 4_000, settledFrom: 'pending', gateway: 'test' },
    ]);
  });

  /** Ends a pending invoice: the plugin cancels it, or its time runs out. */
  const end = async (id: string, how: 'cancelled' | 'expired') => {
    if (how === 'cancelled') return t.hr().payments.cancelInvoice({ id });

    await adminDb()
      .update(paymentInvoices)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(paymentInvoices.id, id));

    return t.hr().payments.getInvoice({ id });
  };

  it.each(['cancelled', 'expired'] as const)(
    'books only the money the payer paid after the invoice was %s, its points given back',
    async (ended) => {
      const invoice = await t.hr().payments.createInvoice({
        ...sale(`late-${ended}`, 10_000),
        pointsAmount: 4_000,
      });

      expect(await end(invoice.id, ended)).toMatchObject({ status: ended });

      // The event tells the plugin there were points to give back, and it reversed its spend.
      expect(await eventsOf(`core.payment.${ended}`, invoice.id)).toMatchObject([
        { pointsAmount: 4_000 },
      ]);

      // The payer paid the 6,000 at the gateway after all: the points no longer pay any of it.
      expect(await t.owner().payments.payTestInvoice({ id: invoice.id })).toMatchObject({
        status: 'paid',
        paidAmount: 6_000,
        pointsAmount: null,
        refundable: { amount: 6_000 },
      });
      expect(await eventsOf('core.payment.paid', invoice.id)).toMatchObject([
        { paidAmount: 6_000, pointsAmount: null, settledFrom: ended },
      ]);
    },
  );

  it('refunds money through the gateway, records points given back, and counts both', async () => {
    const invoice = await t.hr().payments.createInvoice({
      ...sale('g2', 10_000),
      pointsAmount: 4_000,
    });

    await t.owner().payments.payTestInvoice({ id: invoice.id });

    const asked = gatewayAsked('refund');

    const refund = (input: { amount?: number; pointsAmount?: number }) =>
      t.hr().payments.refund({ id: invoice.id, reason: 'Returned', ...input });

    const both = await refund({ amount: 2_000, pointsAmount: 1_000 });

    expect(both.refund).toMatchObject({
      amount: 2_000,
      pointsAmount: 1_000,
      method: 'gateway',
      status: 'succeeded',
    });
    expect(both.invoice).toMatchObject({
      status: 'paid',
      refundedAmount: 3_000,
      refundable: { amount: 4_000 },
    });
    // The gateway gives back the money alone.
    expect(asked.mock.calls.map(([, call]) => call.amount)).toEqual([2_000]);

    // Points alone go back without the gateway.
    const points = await refund({ amount: 0, pointsAmount: 2_000 });

    expect(points.refund).toMatchObject({
      amount: 0,
      pointsAmount: 2_000,
      method: 'manual',
      status: 'succeeded',
    });
    expect(points.invoice).toMatchObject({ refundedAmount: 5_000, refundable: { amount: 4_000 } });

    // Never more than is left of either.
    await expect(refund({ amount: 0, pointsAmount: 1_001 })).rejects.toMatchObject({
      status: 409,
      code: 'NOT_REFUNDABLE',
    });
    await expect(refund({ amount: 4_001 })).rejects.toMatchObject({
      status: 409,
      code: 'NOT_REFUNDABLE',
    });

    // The rest: all the money left (no amount) and the last of the points.
    const rest = await refund({ pointsAmount: 1_000 });

    expect(rest.refund).toMatchObject({ amount: 4_000, pointsAmount: 1_000 });
    expect(rest.invoice).toMatchObject({
      status: 'refunded',
      refundedAmount: 10_000,
      refundable: { amount: 0 },
    });
    expect(asked.mock.calls.map(([, call]) => call.amount)).toEqual([2_000, 4_000]);
    asked.mockRestore();
    expect(
      (await eventsOf('core.payment.refunded', invoice.id)).map((payload) => [
        payload.refundAmount,
        payload.refundPointsAmount,
        payload.refundedAmount,
        payload.full,
      ]),
    ).toEqual([
      [4_000, 1_000, 10_000, true],
      [0, 2_000, 5_000, false],
      [2_000, 1_000, 3_000, false],
    ]);
    expect(
      (await t.hr().payments.refunds({ id: invoice.id })).data.map((row) => row.pointsAmount),
    ).toEqual([1_000, 2_000, 1_000]);
  });

  it('records neither part of a refund of money and points the gateway refuses', async () => {
    const invoice = await t.hr().payments.createInvoice({
      ...sale('g3', 10_000),
      pointsAmount: 4_000,
    });

    const refusing = (fails: boolean) =>
      adminDb()
        .update(paymentInvoices)
        .set({
          payment: sql`${paymentInvoices.payment} || ${JSON.stringify({ testRefundFails: fails })}::jsonb`,
        })
        .where(eq(paymentInvoices.id, invoice.id));

    const refund = (dedupeKey: string) =>
      t.hr().payments.refund({
        id: invoice.id,
        amount: 2_000,
        pointsAmount: 1_000,
        reason: 'Returned',
        dedupeKey,
      });

    await t.owner().payments.payTestInvoice({ id: invoice.id });
    await refusing(true);

    // Refused: kept as failed, the invoice as it was. The plugin gives no points back.
    const refused = await refund('order:g3:return');

    expect(refused.refund).toMatchObject({ status: 'failed', amount: 2_000, pointsAmount: 1_000 });
    expect(refused.invoice).toMatchObject({ refundedAmount: 0, refundable: { amount: 6_000 } });
    expect((await refund('order:g3:return')).refund.id).toBe(refused.refund.id);

    // The gateway works again: a new key refunds both, and then the plugin reverses the points.
    await refusing(false);
    expect((await refund('order:g3:return:2')).invoice).toMatchObject({
      refundedAmount: 3_000,
      refundable: { amount: 4_000 },
    });
  });

  it('gives a sale points paid all of back as points, recorded without a gateway', async () => {
    const all = await t.hr().payments.recordPayment({
      ...sale('p1', 5_000),
      method: 'points',
      pointsAmount: 5_000,
    });

    await expect(t.hr().payments.refund({ id: all.id, reason: 'Cancelled' })).rejects.toMatchObject(
      { status: 409, code: 'NOT_REFUNDABLE' },
    );

    const back = await t.hr().payments.refund({
      id: all.id,
      amount: 0,
      pointsAmount: 5_000,
      reason: 'Cancelled',
      dedupeKey: 'p1-back',
    });

    expect(back).toMatchObject({
      refund: { amount: 0, pointsAmount: 5_000, method: 'manual', status: 'succeeded' },
      invoice: { status: 'refunded', refundedAmount: 5_000 },
    });
    // A retry answers the first.
    expect(
      (
        await t.hr().payments.refund({
          id: all.id,
          amount: 0,
          pointsAmount: 5_000,
          reason: 'Cancelled',
          dedupeKey: 'p1-back',
        })
      ).refund.id,
    ).toBe(back.refund.id);
  });

  it('records a cash sale’s money back by hand, its points without the gateway', async () => {
    const paid = await t.hr().payments.recordPayment({
      ...sale('c1', 8_000),
      method: 'cash',
      pointsAmount: 2_000,
    });

    await expect(
      t.hr().payments.refund({ id: paid.id, amount: 1_000, reason: 'Back' }),
    ).rejects.toMatchObject({ status: 409, code: 'PARTIAL_NOT_SUPPORTED' });
    expect(
      await t.hr().payments.refund({ id: paid.id, amount: 0, pointsAmount: 500, reason: 'Back' }),
    ).toMatchObject({ refund: { method: 'manual' }, invoice: { refundedAmount: 500 } });
    expect(
      await t.hr().payments.refund({ id: paid.id, amount: 6_000, manual: true, reason: 'Back' }),
    ).toMatchObject({
      refund: { amount: 6_000, pointsAmount: null, method: 'manual' },
      invoice: { status: 'paid', refundedAmount: 6_500, refundable: { amount: 0 } },
    });
  });
});
