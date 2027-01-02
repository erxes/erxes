import { paymentRefunds } from '@erxes/core-db/schema';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { Id, isoDate } from './common';
import { InvoiceLineInput } from './invoiceLines';
import { PointsAmount } from './paymentInputs';
import { DedupeKey } from './platform';

export const Refund = createSelectSchema(paymentRefunds, {
  id: Id,
  invoiceId: Id,
  amount: () => z.int(),
  pointsAmount: () => z.int().nullable(),
  createdAt: isoDate,
}).pick({
  id: true,
  invoiceId: true,
  /** Money sent back; 0 when only points went back. */
  amount: true,
  /**
   * The money worth of the points it gives back, which the caller reverses with `loyalty.reverse`
   * once the refund succeeded; null: none.
   */
  pointsAmount: true,
  reason: true,
  /** `gateway`: sent through it; `manual`: the organisation paid it back itself and recorded it. */
  method: true,
  /** The gateway's id of it; null when it gave none. */
  gatewayRefundId: true,
  /**
   * `pending`: the gateway hasn't finished it, or gave no clear answer (then `gatewayRefundId` is
   * null and `settleRefund` ends it); `core.payment.refunded` tells when it succeeded.
   */
  status: true,
  error: true,
  /** Who asked: a team member (`requestedBy` = user id), a plugin (its name) or `system`. */
  requestedByType: true,
  requestedBy: true,
  createdAt: true,
});

export type Refund = z.infer<typeof Refund>;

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
    /**
     * What the invoice still sells after this refund, adding up to what is left of its amount (400
     * LINES_MISMATCH): its eBarimt receipt then lists only these. Left out, every line it sold
     * stays on the receipt at its share of what is left.
     */
    lines: z.array(InvoiceLineInput).max(100).optional(),
    dedupeKey: DedupeKey.optional(),
  })
  .refine((refund) => refund.amount !== 0 || refund.pointsAmount !== undefined, {
    message: 'more than 0, unless pointsAmount gives points back alone',
    path: ['amount'],
  });

export type RefundRequest = z.infer<typeof RefundRequest>;

/** How a refund the gateway gave no clear answer about ended, as its dashboard shows it. */
export const SettleRefund = z.object({ id: Id, status: Refund.shape.status.exclude(['pending']) });

export type SettleRefund = z.infer<typeof SettleRefund>;
