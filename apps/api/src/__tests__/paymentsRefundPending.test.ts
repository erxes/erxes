import { paymentInvoices, paymentRefunds } from '@erxes/core-db';
import { eq, inArray, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { resumeRefundChecks } from '~/modules/payments/refundChecks';
import { adminDb, useTestDatabase } from './db';
import { makeDue, settle } from './settle';
import { useTwoOrgs } from './support';

/** Runs the refund checks that wait for their time. */
const check = async () => {
  await makeDue();
  await settle();
};

describe('refunds the gateway has not finished', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  /** A paid invoice of 1,000 whose gateway leaves refunds pending; `refundId` says how they end. */
  const paidInvoice = async (reference: string, refundId: string) => {
    const { id } = await t.hr().payments.createInvoice({
      amount: 1000,
      description: reference,
      referenceType: 'order',
      referenceId: reference,
    });

    await t.owner().payments.payTestInvoice({ id });
    await adminDb()
      .update(paymentInvoices)
      .set({ payment: { testPaid: true, testRefundPending: refundId } })
      .where(eq(paymentInvoices.id, id));

    return id;
  };

  const announced = async (id: string) =>
    (await t.owner().events.list({ type: 'core.payment.refunded' })).data.filter(
      (event) => event.entityId === id,
    );

  beforeAll(async () => {
    await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} });
  });

  it('holds the money, books the refund once the gateway finished it, and announces it once', async () => {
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
  });

  it('keeps asking while the gateway has not finished it or cannot be reached', async () => {
    const ids = [
      await paidInvoice('waits', 'refund_waits'),
      await paidInvoice('unreachable', 'refund_unreachable'),
    ];

    const statuses = async () =>
      (await Promise.all(ids.map((id) => t.hr().payments.refunds({ id })))).map(({ data }) =>
        data.map((row) => row.status),
      );

    await Promise.all(ids.map((id) => t.hr().payments.refund({ id, reason: 'Returned' })));
    await check();
    await check();

    expect(await statuses()).toEqual([['pending'], ['pending']]);

    // The gateway finishes both: the next check books them.
    await adminDb()
      .update(paymentRefunds)
      .set({ gatewayRefundId: 'refund_succeeded' })
      .where(inArray(paymentRefunds.invoiceId, ids));
    await check();

    expect(await statuses()).toEqual([['succeeded'], ['succeeded']]);
  });

  it('starts the checks again for a pending refund whose checks were all lost', async () => {
    const id = await paidInvoice('lost', 'refund_waits');
    const { refund } = await t.hr().payments.refund({ id, reason: 'Returned' });

    await adminDb().execute(
      sql`delete from core_queue.job where data->'payload'->>'refundId' = ${refund.id}`,
    );
    await adminDb()
      .update(paymentRefunds)
      .set({ gatewayRefundId: 'refund_succeeded' })
      .where(eq(paymentRefunds.id, refund.id));
    await check();

    expect((await t.hr().payments.refunds({ id })).data).toMatchObject([{ status: 'pending' }]);

    await resumeRefundChecks();
    await check();

    expect((await t.hr().payments.refunds({ id })).data).toMatchObject([{ status: 'succeeded' }]);
    expect(await t.hr().payments.getInvoice({ id })).toMatchObject({ refundedAmount: 1000 });
  });
});
