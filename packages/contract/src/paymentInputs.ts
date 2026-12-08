import { RECORDED_PAYMENT_METHODS } from '@erxes/core-db/enums';
import { z } from 'zod';
import { Id } from './common';
import { TaxBuyer } from './ebarimt';
import { InvoiceLineInput } from './invoiceLines';
import { Currency } from './money';
import { MethodShare } from './paymentMethods';
import { DedupeKey } from './platform';

// What the payment procedures take: an invoice's fields, a payment recorded as taken outside a
// gateway, a refund. `./payments` gives them out too, as it always has.

/** The caller's own data on an invoice (order lines, room number): at most 8 KB of JSON, returned in events. */
export const InvoiceMetadata = z
  .record(z.string(), z.unknown())
  .refine((value) => JSON.stringify(value).length <= 8192, 'at most 8 KB of JSON');

/** What an invoice is for, whether it goes to a gateway or records a payment made outside one. */
export const InvoiceFields = z.object({
  amount: z.int().min(1).max(1_000_000_000_00),
  currency: Currency.optional(),
  description: z.string().trim().min(1).max(255),
  /** The caller's record it is for: `order` and its id. */
  referenceType: z.string().trim().min(1).max(60),
  referenceId: z.string().trim().min(1).max(100),
  dedupeKey: DedupeKey.optional(),
  metadata: InvoiceMetadata.optional(),
  lines: z.array(InvoiceLineInput).max(100).optional(),
  /** Who the tax receipt is for, where the organisation issues them (eBarimt). */
  taxBuyer: TaxBuyer.optional(),
  /** False: no tax receipt for it, as for an order that needs none. */
  taxReceipt: z.boolean().default(true),
  /**
   * The eBarimt config that issues its receipt (`ebarimt.configs`); none: the default. 404 for an
   * unknown one; 400 EBARIMT_CONFIG_OFF for one turned off, when the invoice gets a receipt.
   */
  ebarimtId: Id.optional(),
});

/** Money in minor units that loyalty points paid: the caller spent them first (`loyalty.spend`). */
const PointsAmount = z.int().min(1);

/** An invoice at a gateway; loyalty points may have paid a part of it. */
export const InvoiceRequest = InvoiceFields.extend({
  gatewayId: Id.optional(),
  /** Minutes the invoice can be paid in (default 30). */
  expiresInMinutes: z
    .int()
    .min(1)
    .max(60 * 24 * 7)
    .default(30),
  /** The payer's phone: StorePay bills it (required there); SocialPay sends the invoice to it. */
  payerPhone: z.string().trim().min(6).max(20).optional(),
  /** The payer's email, prefilled on card pages (Stripe, PayPal). */
  payerEmail: z.email().max(200).optional(),
  /** Where card pages (Golomt, TDB, HiPay, Stripe, PayPal) send the payer once done. */
  returnUrl: z
    .url({ protocol: /^https?$/ })
    .max(1000)
    .optional(),
  /** What loyalty points paid of `amount`, less than all of it: the gateway takes the rest. */
  pointsAmount: PointsAmount.optional(),
}).refine(
  (invoice) => invoice.pointsAmount === undefined || invoice.pointsAmount < invoice.amount,
  { message: 'less than amount: the gateway takes the rest', path: ['pointsAmount'] },
);

export type InvoiceRequest = z.infer<typeof InvoiceRequest>;

/** Money back for a paid invoice: all the money that is left unless `amount`. */
export const RefundRequest = z
  .object({
    id: Id,
    /** Money to send back; 0 when only points go back. */
    amount: z.int().min(0).optional(),
    /**
     * The money worth of the points it gives back; the caller reverses them with
     * `loyalty.reverse` once the refund succeeded.
     */
    pointsAmount: PointsAmount.optional(),
    reason: z.string().trim().min(1).max(255),
    manual: z.boolean().default(false),
    dedupeKey: DedupeKey.optional(),
  })
  .refine((refund) => refund.amount !== 0 || refund.pointsAmount !== undefined, {
    message: 'more than 0, unless pointsAmount gives points back alone',
    path: ['amount'],
  });

export type RefundRequest = z.infer<typeof RefundRequest>;

/**
 * Points pay a part, or all of it with method `points`, the one case that method is for; then
 * nothing is left to split.
 */
const recordedIssues = (
  payment: { amount: number; method: string; pointsAmount?: number; split?: unknown[] },
  context: z.RefinementCtx,
) => {
  const allPoints = payment.pointsAmount === payment.amount;

  if (payment.pointsAmount !== undefined && payment.pointsAmount > payment.amount) {
    context.addIssue({ code: 'custom', path: ['pointsAmount'], message: 'at most amount' });
  }

  if (allPoints !== (payment.method === 'points')) {
    const message = allPoints
      ? 'points paid all of it: method points'
      : 'points only when points pay all of it (pointsAmount equal to amount)';

    context.addIssue({ code: 'custom', path: ['method'], message });
  }

  if (allPoints && payment.split) {
    context.addIssue({ code: 'custom', path: ['split'], message: 'points paid all of it' });
  }
};

/** A payment taken outside a gateway, recorded as a paid invoice. */
export const RecordedPayment = InvoiceFields.extend({
  /** The method that paid most of it: what lists and the audit trail show. */
  method: z.enum(RECORDED_PAYMENT_METHODS),
  /**
   * Taken with several methods, each once, `method` the largest share (400 SPLIT_MISMATCH unless
   * the shares add up to `amount` less `pointsAmount`; a retry with its `dedupeKey` gets the stored
   * payment). One eBarimt receipt lists each share by what PosAPI tells apart: cash as cash, card
   * and transfer as non-cash. Cut after a partial refund, the shares round in the order cash,
   * card, transfer, the last taking the remainder.
   */
  split: z.array(MethodShare).min(2).optional(),
  /** What loyalty points paid of `amount`; `method` and `split` took the rest. */
  pointsAmount: PointsAmount.optional(),
}).superRefine(recordedIssues);

export type RecordedPayment = z.infer<typeof RecordedPayment>;
