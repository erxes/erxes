import { paymentInvoices, paymentRefunds } from '@erxes/core-db';
import { sql } from 'drizzle-orm';

/**
 * In a select from invoices: the money worth of the loyalty points the invoice's refunds that
 * succeeded gave back. The caller reverses the points itself once a refund succeeded; payments
 * only keeps the number, and eBarimt takes it off what points paid. Written with its own alias:
 * a select from one table drops table names from the columns of an expression it selects.
 */
export const pointsRefunded = sql<number>`(select coalesce(sum(refund.points_amount), 0)
  from ${paymentRefunds} refund
  where refund.invoice_id = ${paymentInvoices}.id and refund.status = 'succeeded')`.mapWith(Number);

/** In a select from invoices: the money its pending refunds asked for, which can't be refunded again. */
export const moneyPending = sql<number>`(select coalesce(sum(refund.amount), 0)
  from ${paymentRefunds} refund
  where refund.invoice_id = ${paymentInvoices}.id and refund.status = 'pending')`.mapWith(Number);

/** `moneyPending` for the points those refunds give back. */
export const pointsPending = sql<number>`(select coalesce(sum(refund.points_amount), 0)
  from ${paymentRefunds} refund
  where refund.invoice_id = ${paymentInvoices}.id and refund.status = 'pending')`.mapWith(Number);
