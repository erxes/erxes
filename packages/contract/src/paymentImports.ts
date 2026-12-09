import { oc } from '@orpc/contract';
import { z } from 'zod';
import { Id } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';
import { DedupeKey } from './platform';
import { InvoiceFields } from './paymentInputs';
import { Invoice } from './payments';

const { CURRENCY_NOT_SUPPORTED, INVALID_PRODUCT, LINES_MISMATCH, NO_GATEWAY } = ERRORS;

const base = oc.errors({
  ...COMMON_ERRORS,
  CURRENCY_NOT_SUPPORTED,
  INVALID_PRODUCT,
  LINES_MISMATCH,
  NO_GATEWAY,
});

const ImportedFields = InvoiceFields.omit({
  dedupeKey: true,
  taxBuyer: true,
  taxReceipt: true,
  ebarimtId: true,
}).extend({
  /** Its old erxes `_id`, kept so references to it still resolve. */
  id: Id.optional(),
  /** The connected gateway it went through. */
  gatewayId: Id,
  createdAt: z.iso.datetime(),
  dedupeKey: DedupeKey,
});

/** A paid or cancelled invoice brought over from old erxes, kept as it was. */
export const ImportedInvoice = z.discriminatedUnion('status', [
  ImportedFields.extend({ status: z.literal('paid'), paidAt: z.iso.datetime() }),
  ImportedFields.extend({ status: z.literal('cancelled'), paidAt: z.never().optional() }),
]);

export type ImportedInvoice = z.infer<typeof ImportedInvoice>;

/** Payments' import route, kept apart from `paymentsContract` for its size. */
export const paymentImportRoutes = {
  importInvoice: base
    .route({
      method: 'POST',
      path: '/payments/invoices/imported',
      successStatus: 201,
      summary: 'Import an old invoice',
      description:
        'Bring a paid or cancelled invoice over from old erxes, with its times. The gateway is never asked, nothing is announced and no tax receipt is issued; a retried `dedupeKey` returns the invoice made the first time. 400 NO_GATEWAY when `gatewayId` is not a payment gateway here',
    })
    .input(ImportedInvoice)
    .output(Invoice),
};
