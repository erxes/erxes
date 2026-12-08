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

/** Money back for a paid invoice: all that is left unless `amount`. */
export const RefundRequest = z.object({
  id: Id,
  amount: z.int().min(1).optional(),
  reason: z.string().trim().min(1).max(255),
  manual: z.boolean().default(false),
  dedupeKey: DedupeKey.optional(),
});

export type RefundRequest = z.infer<typeof RefundRequest>;

/** A payment taken outside a gateway, recorded as a paid invoice. */
export const RecordedPayment = InvoiceFields.extend({
  /** The method that paid most of it: what lists and the audit trail show. */
  method: z.enum(RECORDED_PAYMENT_METHODS),
  /**
   * Taken with several methods, each once, `method` the largest share (400 SPLIT_MISMATCH unless
   * the shares add up to `amount`; a retry with its `dedupeKey` gets the stored payment). One eBarimt
   * receipt lists each share by what PosAPI tells apart: cash as cash, card and transfer as
   * non-cash. Cut after a partial refund, the shares round in the order cash, card, transfer, the
   * last taking the remainder.
   */
  split: z.array(MethodShare).min(2).optional(),
});

export type RecordedPayment = z.infer<typeof RecordedPayment>;
