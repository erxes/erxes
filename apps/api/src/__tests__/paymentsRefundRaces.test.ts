import { paymentInvoices, paymentRefunds } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { EventEmitter, once } from 'node:events';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vite-plus/test';
import { gatewayOf } from '~/modules/integrations/registry';
import { adminDb, useTestDatabase } from './db';
import { useTwoOrgs } from './support';

/** The gateway takes a refund (`asked`) and answers it on `answer`, at the latest when the test ends. */
const slowGateway = () => {
  const events = new EventEmitter();
  const asked = once(events, 'asked');
  const answered = once(events, 'answer');
  const answer = () => events.emit('answer');

  const refund = vi.spyOn(gatewayOf('test').payments, 'refund').mockImplementation(async () => {
    events.emit('asked');
    await answered;

    return { refundId: 'R-1' };
  });

  onTestFinished(() => {
    answer();
  });

  return { refund, asked, answer };
};

describe('refunds while the gateway is asked', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  afterEach(() => vi.restoreAllMocks());

  const paidInvoice = async (reference: string) => {
    const { id } = await t.hr().payments.createInvoice({
      amount: 1000,
      description: reference,
      referenceType: 'order',
      referenceId: reference,
    });

    await t.owner().payments.payTestInvoice({ id });

    return id;
  };

  it('records the refund and lets go of the invoice before asking the gateway', async () => {
    await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} });

    const id = await paidInvoice('slow');
    const gateway = slowGateway();
    const input = { id, amount: 600, reason: 'Returned', dedupeKey: 'r1' };
    const first = t.hr().payments.refund(input);

    await gateway.asked;

    // Whatever happens to this process now, the refund is on record and its money held.
    expect(
      await adminDb()
        .select({ status: paymentRefunds.status, amount: paymentRefunds.amount })
        .from(paymentRefunds)
        .where(eq(paymentRefunds.invoiceId, id)),
    ).toEqual([{ status: 'pending', amount: 600 }]);

    // The invoice can be written to, and a retry finds the refund instead of asking again.
    await adminDb().transaction(async (tx) => {
      await tx.execute(sql`set local lock_timeout = '1s'`);
      await tx
        .update(paymentInvoices)
        .set({ metadata: { note: 'written' } })
        .where(eq(paymentInvoices.id, id));
    });

    const retried = await t.hr().payments.refund(input);

    expect(retried.refund).toMatchObject({ status: 'pending', amount: 600 });
    await expect(
      t.hr().payments.refund({ id, amount: 500, reason: 'other' }),
    ).rejects.toMatchObject({ code: 'NOT_REFUNDABLE' });

    gateway.answer();

    const { refund, invoice } = await first;

    expect(refund).toMatchObject({
      id: retried.refund.id,
      status: 'succeeded',
      gatewayRefundId: 'R-1',
    });
    expect(invoice).toMatchObject({ refundedAmount: 600, refundable: { amount: 400 } });
    expect(gateway.refund).toHaveBeenCalledTimes(1);
  });

  it('asks the gateway once when one refund is sent twice at the same time', async () => {
    const id = await paidInvoice('twice');
    const gateway = slowGateway();
    const input = { id, reason: 'Returned', dedupeKey: 'r2' };
    const both = [t.hr().payments.refund(input), t.hr().payments.refund(input)];

    await gateway.asked;
    gateway.answer();

    const [one, other] = await Promise.all(both);

    expect(one?.refund.id).toBe(other?.refund.id);
    expect(gateway.refund).toHaveBeenCalledTimes(1);
    expect(await t.hr().payments.getInvoice({ id })).toMatchObject({
      status: 'refunded',
      refundedAmount: 1000,
    });
  });
});
