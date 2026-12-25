import { type Db, paymentInvoices, paymentRefunds } from '@erxes/core-db';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { oneRow } from '~/lib/rows';
import { recordAudit } from '~/modules/audit/audit.service';
import { publishCoreEvents } from '~/modules/events/events.service';
import { eventPayload, type InvoiceRow, invoiceWithGateway } from './invoiceState';

export type RefundRow = typeof paymentRefunds.$inferSelect;

/**
 * Books a succeeded refund on the invoice (its row locked), its money and its points alike, then
 * its event and audit entry.
 */
export const applyRefund = async (client: Db, invoice: InvoiceRow, refund: RefundRow) => {
  const back = refund.amount + (refund.pointsAmount ?? 0);
  const full = invoice.refundedAmount + back === (invoice.paidAmount ?? invoice.amount);

  const updated = oneRow(
    await client
      .update(paymentInvoices)
      .set({
        refundedAmount: sql`${paymentInvoices.refundedAmount} + ${back}`,
        status: full ? 'refunded' : 'paid',
        ...(refund.keptLines && { keptLines: refund.keptLines }),
        updatedAt: sql`now()`,
      })
      .where(eq(paymentInvoices.id, invoice.id))
      .returning(),
  );

  await publishCoreEvents(client, {
    type: 'core.payment.refunded',
    entityType: 'payment_invoice',
    entityId: invoice.id,
    payload: {
      ...eventPayload(updated),
      refundId: refund.id,
      refundAmount: refund.amount,
      refundPointsAmount: refund.pointsAmount,
      refundedAmount: updated.refundedAmount,
      full,
      method: refund.method,
    },
  });
  await recordAudit(client, {
    action: 'payment.refunded',
    targetType: 'payment_invoice',
    targetId: invoice.id,
    targetLabel: invoice.description,
    metadata: {
      amount: refund.amount,
      currency: invoice.currency,
      method: refund.method,
      reason: refund.reason,
      source: invoice.source,
      reference: `${invoice.referenceType}:${invoice.referenceId}`,
      ...(refund.pointsAmount !== null && { pointsAmount: refund.pointsAmount }),
    },
  });

  return updated;
};

/**
 * Ends a pending refund, once: succeeded and booked on its invoice, or failed with nothing
 * booked. No refund comes back when it wasn't pending any more, or when its gateway refund id
 * changed since `pending` was read (a member can't settle one the gateway is still asked about).
 */
export const endRefund = async (
  client: Db,
  pending: RefundRow,
  outcome: {
    status: 'succeeded' | 'failed';
    error: string | null;
    gatewayRefundId?: string | null;
  },
) => {
  // Refunds of one invoice take turns on its row, as in `refundInvoice`.
  const { invoice } = await invoiceWithGateway(client, pending.invoiceId, true);

  const [refund] = await client
    .update(paymentRefunds)
    .set(outcome)
    .where(
      and(
        eq(paymentRefunds.id, pending.id),
        eq(paymentRefunds.status, 'pending'),
        pending.gatewayRefundId === null
          ? isNull(paymentRefunds.gatewayRefundId)
          : eq(paymentRefunds.gatewayRefundId, pending.gatewayRefundId),
      ),
    )
    .returning();

  if (refund?.status === 'succeeded') await applyRefund(client, invoice, refund);

  return { invoice, refund };
};

/** The audit entry of a pending refund that ended failed: what it held is free again. */
export const auditFailedRefund = (client: Db, invoice: InvoiceRow, refund: RefundRow) =>
  recordAudit(client, {
    action: 'payment.refund_failed',
    targetType: 'payment_invoice',
    targetId: refund.invoiceId,
    targetLabel: invoice.description,
    metadata: { amount: refund.amount, currency: invoice.currency, reason: refund.reason },
  });
