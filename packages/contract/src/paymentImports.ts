import { IMPORTED_INVOICE_STATUSES } from '@erxes/core-db/enums';
import { oc } from '@orpc/contract';
import { z } from 'zod';
import { Id } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';
import { DedupeKey } from './platform';
import { Invoice, InvoiceFields } from './payments';

const { CURRENCY_NOT_SUPPORTED, INVALID_PRODUCT, LINES_MISMATCH, NO_GATEWAY } = ERRORS;

const base = oc.errors({
  ...COMMON_ERRORS,
  CURRENCY_NOT_SUPPORTED,
  INVALID_PRODUCT,
  LINES_MISMATCH,
  NO_GATEWAY,
});

/** A paid or cancelled invoice brought over from old erxes, kept as it was. */
export const ImportedInvoice = InvoiceFields.omit({
  dedupeKey: true,
  taxBuyer: true,
  taxReceipt: true,
  ebarimtId: true,
})
  .extend({
    /** The connected gateway it went through. */
    gatewayId: Id,
    status: z.enum(IMPORTED_INVOICE_STATUSES),
    createdAt: z.iso.datetime(),
    /** When it was paid: a paid invoice only. */
    paidAt: z.iso.datetime().optional(),
    dedupeKey: DedupeKey,
  })
  .refine((invoice) => (invoice.status === 'paid') === Boolean(invoice.paidAt), {
    path: ['paidAt'],
    message: 'a paid invoice only, and every paid one',
  });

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
