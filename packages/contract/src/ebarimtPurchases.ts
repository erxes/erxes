import { ebarimtPurchaseLinks, ebarimtPurchases } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';
import { CursorQuery, cursorPageOf, Id, isoDate } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';

/** How a config reaches its company's purchases, and its last fetch. The password and key stay out. */
export const EbarimtPurchaseLink = createSelectSchema(ebarimtPurchaseLinks, {
  fetchStartedAt: isoDate,
  fetchedAt: isoDate,
  createdAt: isoDate,
  updatedAt: isoDate,
}).pick({
  settingsId: true,
  /** The tax office's sign-in (its Keycloak realm) and its eBarimt API. */
  authUrl: true,
  apiUrl: true,
  username: true,
  regNo: true,
  /** The last fetch: `running`, `done` or `failed`, with its days and the bills it read. */
  fetchStatus: true,
  fetchFrom: true,
  fetchTo: true,
  fetchCount: true,
  fetchError: true,
  fetchStartedAt: true,
  fetchedAt: true,
  createdAt: true,
  updatedAt: true,
});

export type EbarimtPurchaseLink = z.infer<typeof EbarimtPurchaseLink>;

const url = (column: z.ZodString) => column.trim().min(1).max(500);
const secret = z.string().trim().min(1).max(500);

const EbarimtPurchaseLinkInput = createUpdateSchema(ebarimtPurchaseLinks, {
  authUrl: url,
  apiUrl: url,
  username: (name) => name.trim().min(1).max(100),
  regNo: (no) =>
    no
      .trim()
      .regex(/^(|\d{7,8}|[А-ЯЁӨҮ]{2}\d{8})$/iu, 'a registration number')
      .max(20),
})
  .pick({ authUrl: true, apiUrl: true, username: true, regNo: true })
  .required({ authUrl: true, apiUrl: true, username: true })
  .extend({
    ebarimtId: Id,
    /** The eBarimt user's password and the API key the tax office issued; left out: kept. */
    password: secret.optional(),
    apiKey: secret.optional(),
  });

/** One purchase receipt: who sold it, when, and its amounts in tögrög's smallest unit. */
export const EbarimtPurchase = createSelectSchema(ebarimtPurchases, {
  id: Id,
  billDate: isoDate,
  createdAt: isoDate,
  updatedAt: isoDate,
}).pick({
  id: true,
  settingsId: true,
  /** The bill's ДДТД. */
  billId: true,
  billDate: true,
  sellerRegNo: true,
  sellerName: true,
  buyerRegNo: true,
  totalAmount: true,
  totalVat: true,
  totalCityTax: true,
  netAmount: true,
  /** `POS` or `INVOICE`: where the seller issued it. */
  fromType: true,
  /** `ТӨЛБӨРИЙН БАРИМТ` or `НЭХЭМЖЛЭХ`, as the tax office names it. */
  receiptType: true,
  createdAt: true,
  updatedAt: true,
});

export type EbarimtPurchase = z.infer<typeof EbarimtPurchase>;

/** Days, as the organisation's calendar has them: from one up to a year apart. */
const DAYS_MAX = 366;

const dayCount = ({ from, to }: { from: string; to: string }) =>
  (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;

export const EbarimtPurchaseFilters = z.object({
  ebarimtId: Id,
  /** Bills issued on or after `from` and on or before `to`, Mongolia's days, as eBarimt has them. */
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  /** The bill (ДДТД), the seller's registration number, or part of its name. */
  search: z.string().trim().min(1).max(200).optional(),
});

export type EbarimtPurchaseFilters = z.output<typeof EbarimtPurchaseFilters>;

export const EbarimtPurchaseQuery = CursorQuery.extend(EbarimtPurchaseFilters.shape);

export type EbarimtPurchaseQuery = z.output<typeof EbarimtPurchaseQuery>;

const {
  EBARIMT_PURCHASES_NOT_LINKED,
  EBARIMT_SIGN_IN_FAILED,
  INVALID_URL,
  TAX_OFFICE_UNAVAILABLE,
} = ERRORS;

const base = oc.errors({
  ...COMMON_ERRORS,
  EBARIMT_PURCHASES_NOT_LINKED,
  EBARIMT_SIGN_IN_FAILED,
  INVALID_URL,
  TAX_OFFICE_UNAVAILABLE,
});

const ConfigRef = z.object({ ebarimtId: Id });

/**
 * A config's purchases: the receipts and invoices other merchants issued to its company, as the
 * tax office's eBarimt holds them (`getSaleListERP`). Staff link the company's eBarimt user, then
 * fetch a range of days; each fetch adds the bills it finds and brings known ones up to date.
 */
export const ebarimtPurchasesContract = {
  purchaseLink: base
    .route({
      method: 'GET',
      path: '/ebarimt/configs/{ebarimtId}/purchase-link',
      summary: 'Get an eBarimt config’s purchase link',
      description:
        'The eBarimt user a config fetches its company’s purchases as, and how its last fetch went; null until one is linked. 404 NOT_FOUND for an unknown config',
    })
    .input(ConfigRef)
    .output(EbarimtPurchaseLink.nullable()),
  savePurchaseLink: base
    .route({
      method: 'PUT',
      path: '/ebarimt/configs/{ebarimtId}/purchase-link',
      summary: 'Link an eBarimt user for purchases',
      description:
        'Link the eBarimt user a config fetches its company’s purchases as, or change it: the tax office’s sign-in and API, the user, its password and the API key the tax office issued (left out: kept). It signs in first. 400 INVALID_URL, 400 EBARIMT_SIGN_IN_FAILED when the tax office refuses the user, password or key (or none is kept yet), 404 NOT_FOUND, 503 TAX_OFFICE_UNAVAILABLE',
    })
    .input(EbarimtPurchaseLinkInput)
    .output(EbarimtPurchaseLink),
  removePurchaseLink: base
    .route({
      method: 'DELETE',
      path: '/ebarimt/configs/{ebarimtId}/purchase-link',
      summary: 'Unlink an eBarimt config’s purchases',
      description:
        'Forget the eBarimt user, its password and key. The purchases fetched stay. 404 NOT_FOUND for an unknown config',
    })
    .input(ConfigRef)
    .output(z.object({ ok: z.literal(true) })),
  fetchPurchases: base
    .route({
      method: 'POST',
      path: '/ebarimt/configs/{ebarimtId}/purchases/fetch',
      summary: 'Fetch an eBarimt config’s purchases',
      description: `Ask eBarimt in the background for the company’s purchases from \`from\` to \`to\` (up to ${DAYS_MAX} days), month by month: new bills are added and known ones brought up to date. The link shows how it goes; asked while one runs, it answers that one. 404 NOT_FOUND, 409 EBARIMT_PURCHASES_NOT_LINKED`,
    })
    .input(
      ConfigRef.extend({ from: z.iso.date(), to: z.iso.date() })
        .refine((range) => range.from <= range.to, 'from comes before to')
        .refine((range) => dayCount(range) <= DAYS_MAX, `up to ${DAYS_MAX} days`),
    )
    .output(EbarimtPurchaseLink),
  purchases: base
    .route({
      method: 'GET',
      path: '/ebarimt/configs/{ebarimtId}/purchases',
      summary: 'List an eBarimt config’s purchases',
      description:
        'The purchases fetched for a config, the latest bill first, found by days and by bill, seller number or name. 404 NOT_FOUND for an unknown config',
    })
    .input(EbarimtPurchaseQuery)
    .output(cursorPageOf(EbarimtPurchase)),
};
