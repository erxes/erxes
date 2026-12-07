import { paymentRefunds } from '@erxes/core-db/schema';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { Id, isoDate } from './common';
import { DedupeKey } from './platform';

export const Refund = createSelectSchema(paymentRefunds, {
  id: Id,
  invoiceId: Id,
  amount: () => z.int(),
  createdAt: isoDate,
}).pick({
  id: true,
  invoiceId: true,
  amount: true,
  reason: true,
  /** `gateway`: sent through it; `manual`: the organisation paid it back itself and recorded it. */
  method: true,
  status: true,
  error: true,
  /** Who asked: a team member (`requestedBy` = user id), a plugin (its name) or `system`. */
  requestedByType: true,
  requestedBy: true,
  createdAt: true,
});

export type Refund = z.infer<typeof Refund>;

/** Money back for a paid invoice: all that is left unless `amount`. */
export const RefundRequest = z.object({
  id: Id,
  amount: z.int().min(1).optional(),
  reason: z.string().trim().min(1).max(255),
  manual: z.boolean().default(false),
  dedupeKey: DedupeKey.optional(),
});

export type RefundRequest = z.infer<typeof RefundRequest>;
