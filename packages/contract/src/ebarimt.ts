import { ebarimtSettings } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';
import { asksFirst, Id, isoDate, listOf } from './common';
import { ebarimtPrintContract } from './ebarimtPrint';
import { ebarimtProductsContract } from './ebarimtProducts';
import { ebarimtItcContract } from './ebarimtItc';
import { ebarimtReceiptListContract } from './ebarimtReceiptList';
import { ebarimtTaxInfoContract } from './ebarimtTaxInfo';
import { ebarimtRecordContract } from './ebarimtReceipts';
import { COMMON_ERRORS, ERRORS } from './errors';

/**
 * Who the invoice's tax receipt is for, where the organisation issues them
 * (eBarimt): a company by its registration (7 digits) or tax number, or a
 * person by their 8-digit eBarimt consumer number. None: a receipt for a person.
 */
export const TaxBuyer = z
  .object({
    companyNo: z
      .string()
      .trim()
      .regex(/^(\d{7}|\d{11}|\d{12}|\d{14}|[А-ЯЁӨҮ]{2}\d{8})$/iu, 'a registration or tax number')
      .optional(),
    consumerNo: z
      .string()
      .trim()
      .regex(/^\d{8}$/, '8 digits')
      .optional(),
  })
  .refine((buyer) => !(buyer.companyNo && buyer.consumerNo), 'a company or a person, not both');

export type TaxBuyer = z.infer<typeof TaxBuyer>;

const percent = (column: z.ZodNumber) => column.min(0).max(100);
const code = (max: number) => (column: z.ZodString) => column.trim().max(max);

/** One eBarimt config: a merchant's PosAPI and how its receipts are taxed. */
export const EbarimtSettings = createSelectSchema(ebarimtSettings, {
  id: Id,
  createdAt: isoDate,
  updatedAt: isoDate,
}).pick({
  id: true,
  /** What staff call it: `Main shop`, `Airport branch`. */
  name: true,
  /** Issues the receipts of invoices that name no config. One per organisation. */
  isDefault: true,
  /**
   * `disabled`: no receipts are sent; the settings stay. An invoice can't name it (400
   * EBARIMT_CONFIG_OFF); a receipt it would send for an invoice that names it, or one it issued,
   * is kept as failed with an error saying it is off.
   */
  status: true,
  posApiUrl: true,
  /**
   * The tax office's taxpayer lookup (`getTinInfo`, `getInfo`) this config checks a company
   * buyer's number with; by default Erkhet's bridge (`EBARIMT_TAXPAYER_URL`).
   */
  taxpayerUrl: true,
  companyName: true,
  merchantTin: true,
  posNo: true,
  districtCode: true,
  branchNo: true,
  /** Whether lines carry VAT and city tax, each at its percent: off is no such tax, 0 % a rate. */
  hasVat: true,
  vatPercent: true,
  hasCityTax: true,
  cityTaxPercent: true,
  classificationCode: true,
  /**
   * How what loyalty points paid of an invoice (`pointsAmount`) goes on its receipts: `payment`,
   * a non-cash payment with tax on the whole sale, or `discount`, off the lines before tax.
   */
  pointsAs: true,
  createdAt: true,
  updatedAt: true,
});

export type EbarimtSettings = z.infer<typeof EbarimtSettings>;

const EbarimtSettingsInput = createUpdateSchema(ebarimtSettings, {
  name: (name) => name.trim().min(1).max(100),
  posApiUrl: (url) => url.trim().min(1).max(500),
  taxpayerUrl: (url) => url.trim().min(1).max(500),
  companyName: (name) => name.trim().min(1).max(200),
  merchantTin: (tin) => tin.trim().regex(/^\d{11,14}$/, '11 to 14 digits'),
  posNo: code(20),
  districtCode: (district) => district.trim().regex(/^\d{4}$/, '4 digits'),
  branchNo: code(20),
  vatPercent: percent,
  cityTaxPercent: percent,
  classificationCode: code(20),
})
  .pick({
    name: true,
    isDefault: true,
    status: true,
    posApiUrl: true,
    taxpayerUrl: true,
    companyName: true,
    merchantTin: true,
    posNo: true,
    districtCode: true,
    branchNo: true,
    hasVat: true,
    vatPercent: true,
    hasCityTax: true,
    cityTaxPercent: true,
    classificationCode: true,
    pointsAs: true,
  })
  // The tax flags too: a percent sent without its flag would silently charge nothing.
  .required({
    name: true,
    posApiUrl: true,
    companyName: true,
    merchantTin: true,
    districtCode: true,
    hasVat: true,
    hasCityTax: true,
  });

const {
  COMPANY_NOT_FOUND,
  EBARIMT_CONFIG_IN_USE,
  EBARIMT_NOT_SET_UP,
  INVALID_URL,
  RECEIPT_NOT_UNCONFIRMED,
  TAX_OFFICE_UNAVAILABLE,
} = ERRORS;

const base = oc.errors({
  ...COMMON_ERRORS,
  COMPANY_NOT_FOUND,
  EBARIMT_CONFIG_IN_USE,
  EBARIMT_NOT_SET_UP,
  INVALID_URL,
  RECEIPT_NOT_UNCONFIRMED,
  TAX_OFFICE_UNAVAILABLE,
});

const InvoiceRef = z.object({ invoiceId: Id });

/** Whether `YYYY-MM-DD HH:MM:SS` names a real moment (not 2026-02-30, not 24:00:00). */
const isPortalDate = (value: string) => {
  const [y, mo, d, h, mi, s] = value.split(/[- :]/).map(Number);
  const at = new Date(Date.UTC(y ?? 0, (mo ?? 0) - 1, d, h, mi, s));

  return (
    at.getUTCFullYear() === y &&
    at.getUTCMonth() + 1 === mo &&
    at.getUTCDate() === d &&
    at.getUTCHours() === h &&
    at.getUTCMinutes() === mi &&
    at.getUTCSeconds() === s
  );
};

/**
 * A bill the eBarimt portal shows, as it shows it: the number (ДДТД, 33 digits), the date and
 * time it was issued, and its lottery number when it has one.
 */
export const PortalBill = z.object({
  id: Id,
  billId: z
    .string()
    .trim()
    .regex(/^\d{33}$/, '33 digits'),
  billDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/, 'YYYY-MM-DD HH:MM:SS')
    .refine(isPortalDate, 'Not a date and time that exists'),
  lottery: z.string().trim().min(1).max(40).optional(),
});

export type PortalBill = z.infer<typeof PortalBill>;

/**
 * eBarimt, Mongolia's tax receipts, as an integration (Settings ›
 * Integrations, `integrations.manage`). An organisation keeps one or more configs, each a
 * merchant's PosAPI; an invoice's `ebarimtId` picks one, else the default issues. When that
 * config is active, every paid invoice in tögrög gets a receipt from its PosAPI, built from the
 * invoice's lines and its `taxBuyer`, except a plugin's whose manifest says
 * `taxReceipts: 'own'`. Product groups put a main product and its sub product on one line; a
 * line is taxed by the organisation's product rule for its product, else by the line's `tax`,
 * else with VAT. A refund returns the receipt, or replaces it with
 * one for what is left. Receipts are sent in the background; a failed one is
 * kept with its error and sent again by `sync`. One PosAPI may have issued without answering
 * (timed out, cut off) is `unconfirmed`: nothing more is sent for its invoice, not even by `sync`,
 * until staff check the eBarimt portal: `markIssued` records the bill it shows, `sendAgain` sends
 * one when it shows none. A receipt whose config is turned off is kept as
 * failed too ("… is off"), not dropped, so turning it back on and syncing sends it. A plugin that
 * sends its own records them with `recordReceipt`, so every receipt of the organisation lists,
 * prints and reports in one place.
 */
export const ebarimtContract = {
  configs: base
    .route({
      method: 'GET',
      path: '/ebarimt/configs',
      summary: 'List eBarimt configs',
      description:
        'The organisation’s eBarimt configs, the default first; empty when it is not set up. Any member reads them (plugins: payments:read), so a plugin’s settings pick one by name and keep its id as `ebarimtId`',
    })
    .output(listOf(EbarimtSettings)),
  createConfig: base
    .route({
      method: 'POST',
      path: '/ebarimt/configs',
      successStatus: 201,
      summary: 'Add an eBarimt config',
      description:
        'Add a merchant’s PosAPI. The first one, or one with `isDefault`, becomes the default. 400 INVALID_URL for a PosAPI address core may not call',
    })
    .input(EbarimtSettingsInput)
    .output(EbarimtSettings),
  updateConfig: base
    .route({
      method: 'PUT',
      path: '/ebarimt/configs/{id}',
      summary: 'Change an eBarimt config',
      description:
        'Change a config; `isDefault` makes it the default. 400 INVALID_URL, 404 NOT_FOUND',
    })
    .input(EbarimtSettingsInput.extend({ id: Id }))
    .output(EbarimtSettings),
  removeConfig: base
    .route({
      method: 'DELETE',
      path: '/ebarimt/configs/{id}',
      summary: 'Remove an eBarimt config',
      description:
        'Remove a config that sent no receipts; the oldest left becomes the default. 409 EBARIMT_CONFIG_IN_USE: turn it off instead',
    })
    .input(z.object({ id: Id }))
    .output(z.object({ ok: z.literal(true) })),
  testConnection: base
    .route({
      method: 'POST',
      path: '/ebarimt/settings/test',
      summary: 'Test a PosAPI connection',
      description: 'Ask a PosAPI for its state, before saving it. 400 INVALID_URL',
    })
    .input(z.object({ posApiUrl: z.string().trim().min(1).max(500) }))
    .output(
      z.object({
        ok: z.boolean(),
        /** Why it failed: unreachable, or what PosAPI said. */
        error: z.string().nullable(),
        /** PosAPI's own answer (its version, merchants and last sync). */
        info: z.record(z.string(), z.unknown()).nullable(),
      }),
    ),
  sync: base
    .route({
      method: 'POST',
      path: '/ebarimt/invoices/{invoiceId}/sync',
      summary: 'Sync an invoice’s receipt',
      description:
        'Bring the invoice’s receipt up to date in the background: send a failed one again, issue a missing one. An unconfirmed receipt holds the invoice until staff resolve it: `markIssued` when the eBarimt portal shows its bill, `sendAgain` when it shows none. 409 EBARIMT_NOT_SET_UP',
      spec: asksFirst('outside'),
    })
    .input(InvoiceRef)
    .output(z.object({ ok: z.literal(true) })),
  sendAgain: base
    .route({
      method: 'POST',
      path: '/ebarimt/receipts/{id}/send-again',
      summary: 'Send an unconfirmed receipt again',
      description:
        'Set an unconfirmed receipt aside (it stays listed, inactive) and sync its invoice, which issues a new receipt while the invoice has an amount left to receipt (none once it is all refunded). Only when the eBarimt portal shows no bill for the sale: else the sale is billed twice, so its config must be on. 404 NOT_FOUND, 409 RECEIPT_NOT_UNCONFIRMED, EBARIMT_NOT_SET_UP',
      spec: asksFirst('outside'),
    })
    .input(z.object({ id: Id }))
    .output(z.object({ ok: z.literal(true) })),
  markIssued: base
    .route({
      method: 'POST',
      path: '/ebarimt/receipts/{id}/issued',
      summary: 'Record an unconfirmed receipt as issued',
      description:
        'The eBarimt portal shows the bill PosAPI never confirmed: record its number (ДДТД) and date exactly as the portal shows them, so a later refund returns that bill. Then the invoice syncs as usual. It only records, so it works with the config turned off too. Sent again with the same bill it answers ok and queues the sync again. 404 NOT_FOUND, 409 RECEIPT_NOT_UNCONFIRMED',
    })
    .input(PortalBill)
    .output(z.object({ ok: z.literal(true) })),
  setBuyer: base
    .route({
      method: 'PUT',
      path: '/ebarimt/invoices/{invoiceId}/buyer',
      summary: 'Change a receipt’s buyer',
      description:
        'Change who the invoice’s receipt is for (an issued one is replaced), or whether it gets one (`taxReceipt: false` returns an issued one). 404 COMPANY_NOT_FOUND, 503 TAX_OFFICE_UNAVAILABLE, 409 EBARIMT_NOT_SET_UP',
      spec: asksFirst('outside'),
    })
    .input(InvoiceRef.extend({ taxBuyer: TaxBuyer.optional(), taxReceipt: z.boolean().optional() }))
    .output(z.object({ ok: z.literal(true) })),
  findCompany: base
    .route({
      method: 'GET',
      path: '/ebarimt/companies/{no}',
      summary: 'Find a company by tax number',
      description:
        'A company’s tax number and name from its registration or tax number, asked at the taxpayer lookup of eBarimt config `ebarimtId`, else of the default config (Erkhet’s bridge when none is set up). 404 COMPANY_NOT_FOUND or an unknown config, 503 TAX_OFFICE_UNAVAILABLE',
    })
    .input(z.object({ no: z.string().trim().min(7).max(14), ebarimtId: Id.optional() }))
    .output(z.object({ tin: z.string(), name: z.string().nullable() })),
  ...ebarimtReceiptListContract,
  ...ebarimtRecordContract,
  ...ebarimtPrintContract,
  ...ebarimtProductsContract,
  ...ebarimtItcContract,
  ...ebarimtTaxInfoContract,
};

export {
  EbarimtItcLink,
  EbarimtItcPurchase,
  EbarimtItcSale,
  EbarimtItcSaleKind,
} from './ebarimtItc';

export {
  EbarimtProductGroup,
  EbarimtProductGroupQuery,
  EbarimtProductGroupRow,
  EbarimtProductRule,
  type EbarimtProductRuleInput,
  type EbarimtProductRuleValues,
} from './ebarimtProducts';

export { EbarimtLineTaxInfo, EbarimtTaxInfo, taxOfLine } from './ebarimtTaxInfo';

export {
  EbarimtReceiptDay,
  EbarimtReceiptDetail,
  EbarimtReceiptLine,
  EbarimtReceiptFilters,
  EbarimtReceiptQuery,
} from './ebarimtReceiptList';
