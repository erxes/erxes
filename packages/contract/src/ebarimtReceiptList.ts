import { oc } from '@orpc/contract';
import { z } from 'zod';
import { CursorQuery, cursorPageOf, Id, listOf } from './common';
import { EbarimtReceipt } from './ebarimtReceipts';
import { COMMON_ERRORS } from './errors';
import { EbarimtReceiptStatus } from './values';

const text = (max: number) => z.string().trim().min(1).max(max);

/**
 * What receipts are found by. A plugin's record (`source`, `referenceId`) matches the invoice's,
 * or the recorded receipt's own. `filter` is the list filter on
 * `views.fields({ recordType: 'ebarimt_receipt' })` (status, config, bill type, days, buyer, the
 * plugin's record…), as views save it.
 */
export const EbarimtReceiptFilters = z.object({
  invoiceId: Id.optional(),
  source: z.string().max(40).optional(),
  referenceId: text(100).optional(),
  status: EbarimtReceiptStatus.optional(),
  /** JSON of a condition group (`RecordFilter`). */
  filter: z.string().max(20_000).optional(),
  /** The bill (ДДТД), the buyer's tax or consumer number or name, or the plugin's record id or number. */
  search: text(200).optional(),
});

export type EbarimtReceiptFilters = z.output<typeof EbarimtReceiptFilters>;

export const EbarimtReceiptQuery = CursorQuery.extend(EbarimtReceiptFilters.shape);

export type EbarimtReceiptQuery = z.output<typeof EbarimtReceiptQuery>;

/** One day's receipts: how many match, and what the issued ones among them came to. */
export const EbarimtReceiptDay = z.object({
  day: z.iso.date(),
  count: z.int(),
  /** Of the issued receipts (`put`, `success`), in tögrög's smallest unit. */
  totalAmount: z.int(),
  totalVat: z.int(),
  totalCityTax: z.int(),
});

export type EbarimtReceiptDay = z.infer<typeof EbarimtReceiptDay>;

/** A line as PosAPI got it, its amounts in tögrög's smallest unit like the receipt's. */
export const EbarimtReceiptLine = z.object({
  name: z.string(),
  barCode: z.string().nullable(),
  measureUnit: z.string().nullable(),
  qty: z.number(),
  unitPrice: z.int(),
  totalVat: z.int(),
  totalCityTax: z.int(),
  totalAmount: z.int(),
});

export type EbarimtReceiptLine = z.infer<typeof EbarimtReceiptLine>;

/**
 * One receipt with what it was sent with: its lines and payments, the config's name, and the
 * receipts linked to it (the one it returned or replaced, and those that returned or replaced it),
 * newest first.
 */
export const EbarimtReceiptDetail = EbarimtReceipt.extend({
  lines: z.array(EbarimtReceiptLine),
  /** `CASH` or `PAYMENT_CARD`, in tögrög's smallest unit. */
  payments: z.array(z.object({ code: z.string(), paidAmount: z.int() })),
  configName: z.string().nullable(),
  linked: z.array(EbarimtReceipt),
});

export type EbarimtReceiptDetail = z.infer<typeof EbarimtReceiptDetail>;

const base = oc.errors(COMMON_ERRORS);

export const ebarimtReceiptListContract = {
  receipt: base
    .route({
      method: 'GET',
      path: '/ebarimt/receipts/{id}',
      summary: 'Get an eBarimt receipt',
      description:
        'One receipt with its lines and payments as PosAPI got them, its config’s name and the receipts it returned or replaced or that returned or replaced it; a plugin reads its own only. 404 NOT_FOUND',
    })
    .input(z.object({ id: Id }))
    .output(EbarimtReceiptDetail),
  receipts: base
    .route({
      method: 'GET',
      path: '/ebarimt/receipts',
      summary: 'List eBarimt receipts',
      description:
        'Receipts, newest first, those core sent and those plugins recorded; a plugin sees its own invoices’ and its recorded ones only. Found by the list filter and search. 400 INVALID_FILTER',
    })
    .input(EbarimtReceiptQuery)
    .output(cursorPageOf(EbarimtReceipt)),
  receiptDays: base
    .route({
      method: 'POST',
      path: '/ebarimt/receipts/days',
      summary: 'Count eBarimt receipts by day',
      description:
        'For each of `days` (in the organisation’s time zone) with a receipt the filters find: how many, and the totals of the issued ones. A list grouped by day asks for the days it shows',
    })
    .input(EbarimtReceiptFilters.extend({ days: z.array(z.iso.date()).min(1).max(62) }))
    .output(listOf(EbarimtReceiptDay)),
};
