import { paymentInvoices, paymentRefunds } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { restartRefundChecks } from '~/modules/payments/refundChecks';
import { adminDb, useTestDatabase } from './db';
import { makeDue, settle } from './settle';
import { useTwoOrgs } from './support';

/** Runs the refund checks that wait for their time. */
const check = async () => {
  await makeDue();
  await settle();
};

/** Refunds asked for a while ago: the gateway won't answer for them any more. */
const age = () =>
  adminDb()
    .update(paymentRefunds)
    .set({ createdAt: sql`now() - interval '2 minutes'` });

describe('refunds the gateway has not finished', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  /** A paid invoice of 1,000; `state` says what the test gateway does with its refunds. */
  const paidWith = async (reference: string, state: Record<string, unknown>) => {
    const { id } = await t.hr().payments.createInvoice({
      amount: 1000,
      description: reference,
      referenceType: 'order',
      referenceId: reference,
    });

    await t.owner().payments.payTestInvoice({ id });
    await adminDb()
      .update(paymentInvoices)
      .set({ payment: { testPaid: true, ...state } })
      .where(eq(paymentInvoices.id, id));

    return id;
  };

  /** Its gateway leaves refunds pending; `refundId` says how they end. */
  const paidInvoice = (reference: string, refundId: string) =>
    paidWith(reference, { testRefundPending: refundId });

  const announced = async (id: string) =>
    (await t.owner().events.list({ type: 'core.payment.refunded' })).data.filter(
      (event) => event.entityId === id,
    );

  it('holds the money, books the refund once the gateway finished it, and announces it once', async () => {
    await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} });

    const id = await paidInvoice('finishes', 'refund_succeeded');
    const part = { id, amount: 600, reason: 'Returned', dedupeKey: 'r1' };
    const { refund, invoice } = await t.hr().payments.refund(part);

    expect(refund).toMatchObject({ status: 'pending', amount: 600 });
    expect(invoice).toMatchObject({
      status: 'paid',
      refundedAmount: 0,
      refundable: { amount: 400 },
    });
    expect(await announced(id)).toEqual([]);

    // What it asks for can't be refunded again, and a retry is the same refund.
    await expect(
      t.hr().payments.refund({ id, amount: 401, reason: 'again', manual: true }),
    ).rejects.toMatchObject({ code: 'NOT_REFUNDABLE' });
    expect((await t.hr().payments.refund(part)).refund.id).toBe(refund.id);

    // The rest meanwhile: the invoice isn't all refunded before the pending one is.
    expect(
      (await t.hr().payments.refund({ id, reason: 'The rest', manual: true })).invoice,
    ).toMatchObject({ status: 'paid', refundedAmount: 400, refundable: { amount: 0 } });
    await expect(t.hr().payments.refund({ id, reason: 'more' })).rejects.toMatchObject({
      code: 'NOT_REFUNDABLE',
    });

    await check();
    await check();

    expect(await t.hr().payments.getInvoice({ id })).toMatchObject({
      status: 'refunded',
      refundedAmount: 1000,
    });
    expect(
      (await announced(id)).map(({ payload }) => [payload.refundAmount, payload.full]),
    ).toEqual(
      expect.arrayContaining([
        [400, false],
        [600, true],
      ]),
    );
    expect(await announced(id)).toHaveLength(2);
  });

  it('gives the money free again when the refund failed after all', async () => {
    const id = await paidInvoice('fails', 'refund_failed');

    await t.hr().payments.refund({ id, reason: 'Returned' });
    await check();

    expect((await t.hr().payments.refunds({ id })).data).toMatchObject([
      { status: 'failed', error: 'The gateway did not complete the refund' },
    ]);
    expect(await t.hr().payments.getInvoice({ id })).toMatchObject({
      status: 'paid',
      refundedAmount: 0,
      refundable: { amount: 1000 },
    });
    expect(await announced(id)).toEqual([]);

    // Checking again finds nothing pending: one audit entry.
    await check();
    expect(
      (await t.owner().audit.list({ targetId: id, action: 'payment.refund_failed' })).data,
    ).toHaveLength(1);
  });

  it('audits a refund the gateway refused once', async () => {
    const id = await paidWith('refused', { testRefundFails: true });
    const { refund } = await t.hr().payments.refund({ id, reason: 'Returned' });

    expect(refund.status).toBe('failed');
    expect(
      (await t.owner().audit.list({ targetId: id, action: 'payment.refund_failed' })).data,
    ).toHaveLength(1);
  });

  it('keeps asking while the gateway has not finished it or cannot be reached', async () => {
    const ids = [
      await paidInvoice('waits', 'refund_waits'),
      await paidInvoice('unreachable', 'refund_unreachable'),
    ];

    await Promise.all(ids.map((id) => t.hr().payments.refund({ id, reason: 'Returned' })));
    await check();
    await check();

    expect(
      (await Promise.all(ids.map((id) => t.hr().payments.refunds({ id })))).map(({ data }) =>
        data.map((row) => row.status),
      ),
    ).toEqual([['pending'], ['pending']]);

    const { rows } = await adminDb().execute(
      `select 1 from core_queue.job where name = 'payment.refund-check' and state = 'created'`,
    );

    expect(rows).toHaveLength(2);
  });

  it('checks a pending refund again once its checks all gave up', async () => {
    const id = await paidInvoice('stalled', 'refund_succeeded');

    const { refund } = await t.hr().payments.refund({ id, reason: 'Returned' });

    await adminDb().execute(
      sql`delete from core_queue.job where data->'payload'->>'refundId' = ${refund.id}`,
    );

    // One check again, and none more while it waits.
    expect(await restartRefundChecks()).toBe(1);
    expect(await restartRefundChecks()).toBe(0);
    await check();

    expect((await t.hr().payments.refunds({ id })).data).toMatchObject([{ status: 'succeeded' }]);
  });

  it('holds the money of a refund without a clear answer until a member settles it', async () => {
    const id = await paidWith('timed out', { testRefundTimesOut: true });
    const { refund } = await t.hr().payments.refund({ id, reason: 'Returned', dedupeKey: 'r1' });

    expect(refund).toMatchObject({
      status: 'pending',
      gatewayRefundId: null,
      error: 'The test gateway did not answer',
    });
    await expect(t.hr().payments.refund({ id, reason: 'again' })).rejects.toMatchObject({
      code: 'NOT_REFUNDABLE',
    });

    // The gateway may still answer.
    await expect(
      t.owner().payments.settleRefund({ id: refund.id, status: 'failed' }),
    ).rejects.toMatchObject({ code: 'NOT_PENDING' });
    await age();

    // Only who may refund settles one, in their own organisation.
    await expect(
      t.other().payments.settleRefund({ id: refund.id, status: 'succeeded' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    // The money never went back: it can be refunded again.
    expect(
      await t.owner().payments.settleRefund({ id: refund.id, status: 'failed' }),
    ).toMatchObject({
      status: 'failed',
      error: 'The test gateway did not answer',
    });
    expect(await announced(id)).toEqual([]);

    const second = await t.hr().payments.refund({ id, reason: 'Once more' });

    expect(second.refund.status).toBe('pending');
    await age();
    expect(
      await t.owner().payments.settleRefund({ id: second.refund.id, status: 'succeeded' }),
    ).toMatchObject({ status: 'succeeded', error: null });
    expect(await t.hr().payments.getInvoice({ id })).toMatchObject({
      status: 'refunded',
      refundedAmount: 1000,
    });
    expect(await announced(id)).toHaveLength(1);
    await expect(
      t.owner().payments.settleRefund({ id: second.refund.id, status: 'failed' }),
    ).rejects.toMatchObject({ code: 'NOT_PENDING' });
  });

  it('leaves a refund the gateway is still working on to the gateway', async () => {
    const id = await paidInvoice('works on it', 'refund_waits');
    const { refund } = await t.hr().payments.refund({ id, reason: 'Returned' });

    await expect(
      t.owner().payments.settleRefund({ id: refund.id, status: 'failed' }),
    ).rejects.toMatchObject({ code: 'NOT_PENDING' });
  });
});
