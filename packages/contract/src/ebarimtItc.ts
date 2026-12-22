import { ebarimtItcLinks } from '@erxes/core-db/schema';
import { EBARIMT_ITC_SALE_KINDS } from '@erxes/core-db/enums';
import { oc } from '@orpc/contract';
import { createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';
import { Id, isoDate } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';

/** How a config reaches its company's data at the tax office. The password and key stay out. */
export const EbarimtItcLink = createSelectSchema(ebarimtItcLinks, {
  createdAt: isoDate,
  updatedAt: isoDate,
}).pick({
  settingsId: true,
  /** The tax office's sign-in (its Keycloak realm) and its eBarimt API. */
  authUrl: true,
  apiUrl: true,
  username: true,
  regNo: true,
  createdAt: true,
  updatedAt: true,
});

export type EbarimtItcLink = z.infer<typeof EbarimtItcLink>;

const url = (column: z.ZodString) => column.trim().min(1).max(500);
const secret = z.string().trim().min(1).max(500);

const EbarimtItcLinkInput = createUpdateSchema(ebarimtItcLinks, {
  authUrl: url,
  apiUrl: url,
  username: (name) => name.trim().min(1).max(100),
  regNo: (no) =>
    no
      .trim()
      .regex(/^(?:\d{7,8}|[А-ЯЁӨҮ]{2}\d{8})?$/iu, 'a registration number')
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

/** In tögrög's smallest unit, as the organisation's receipts. */
const amount = z.int();

/** The bill's ДДТД, when it was printed and its amounts, as eBarimt has them. */
const Bill = z.object({
  billId: z.string(),
  billDate: isoDate(),
  totalAmount: amount,
  totalVat: amount,
  totalCityTax: amount,
  netAmount: amount,
  /** Where it was issued: `POS` (PosAPI), `INVOICE`, `ebarimt`. */
  fromType: z.string(),
});

/** A bill another merchant issued to the company. */
export const EbarimtItcPurchase = Bill.extend({
  sellerRegNo: z.string(),
  sellerName: z.string(),
  buyerRegNo: z.string(),
  /** As the tax office names it: `ТӨЛБӨРИЙН БАРИМТ` or `НЭХЭМЖЛЭХ`. */
  receiptType: z.string(),
});

export type EbarimtItcPurchase = z.infer<typeof EbarimtItcPurchase>;

/** A bill the company issued, from any system: erxes, another POS, a batch. */
export const EbarimtItcSale = Bill.extend({
  /** Empty for a person's bill. */
  buyerRegNo: z.string(),
  buyerName: z.string(),
  posNo: z.string(),
  /** The system that issued it (`operatorName`). */
  operatorName: z.string(),
  /** As the tax office names it: `НӨАТ ногдох`, … */
  taxType: z.string(),
  districtCode: z.string(),
  /** The batch head's ДДТД for a bill in a batch (`prParentRno`); null otherwise. */
  parentBillId: z.string().nullable(),
});

export type EbarimtItcSale = z.infer<typeof EbarimtItcSale>;

export const EbarimtItcSaleKind = z.enum(EBARIMT_ITC_SALE_KINDS);

export type EbarimtItcSaleKind = z.infer<typeof EbarimtItcSaleKind>;

const { EBARIMT_ITC_NOT_LINKED, EBARIMT_SIGN_IN_FAILED, INVALID_URL, TAX_OFFICE_UNAVAILABLE } =
  ERRORS;

const base = oc.errors({
  ...COMMON_ERRORS,
  EBARIMT_ITC_NOT_LINKED,
  EBARIMT_SIGN_IN_FAILED,
  INVALID_URL,
  TAX_OFFICE_UNAVAILABLE,
});

const ConfigRef = z.object({ ebarimtId: Id });

/** One of Mongolia's days, as eBarimt counts them. */
const DayAsk = ConfigRef.extend({ day: z.iso.date() });

const asked =
  '404 NOT_FOUND for an unknown config, 409 EBARIMT_ITC_NOT_LINKED, 400 EBARIMT_SIGN_IN_FAILED when the tax office refuses the user or key, 503 TAX_OFFICE_UNAVAILABLE when it can’t be reached or answers an error';

/**
 * A config's company at the tax office's eBarimt API (ITC): staff link its eBarimt user, then a
 * plugin asks for a day's purchases or sales and keeps them. Core keeps no bill.
 */
export const ebarimtItcContract = {
  itcLink: base
    .route({
      method: 'GET',
      path: '/ebarimt/configs/{ebarimtId}/itc-link',
      summary: 'Get an eBarimt config’s ITC link',
      description:
        'The eBarimt user a config reaches its company’s purchases and sales as; null until one is linked. 404 NOT_FOUND for an unknown config',
    })
    .input(ConfigRef)
    .output(EbarimtItcLink.nullable()),
  saveItcLink: base
    .route({
      method: 'PUT',
      path: '/ebarimt/configs/{ebarimtId}/itc-link',
      summary: 'Link an eBarimt user at ITC',
      description:
        'Link the eBarimt user a config reaches its company’s purchases and sales as, or change it: the tax office’s sign-in and API, the user, its password and the API key the tax office issued (left out: kept). It signs in first. 400 INVALID_URL, 400 EBARIMT_SIGN_IN_FAILED when the tax office refuses the user or password (or none is kept yet), 404 NOT_FOUND, 503 TAX_OFFICE_UNAVAILABLE',
    })
    .input(EbarimtItcLinkInput)
    .output(EbarimtItcLink),
  removeItcLink: base
    .route({
      method: 'DELETE',
      path: '/ebarimt/configs/{ebarimtId}/itc-link',
      summary: 'Unlink an eBarimt config from ITC',
      description:
        'Forget the eBarimt user, its password and key. 404 NOT_FOUND for an unknown config',
    })
    .input(ConfigRef)
    .output(z.object({ ok: z.literal(true) })),
  itcPurchases: base
    .route({
      method: 'GET',
      path: '/ebarimt/configs/{ebarimtId}/itc/purchases',
      summary: 'Read a day’s eBarimt purchases',
      description: `The bills other merchants issued to the config’s company on a day, as eBarimt lists them now (\`getSaleListERP\`), each bill once. A bill eBarimt dates before the day is a payment receipt it dates in UTC: it is read so. Core keeps none. ${asked}`,
    })
    .input(DayAsk)
    .output(z.object({ bills: z.array(EbarimtItcPurchase) })),
  itcSales: base
    .route({
      method: 'GET',
      path: '/ebarimt/configs/{ebarimtId}/itc/sales',
      summary: 'Read a day’s eBarimt sales',
      description: `The bills the config’s company issued on a day from any system, as eBarimt lists them now (\`getSalesTotalData\`), each bill once; \`kind\` narrows them (default \`all\`). The live tax office answers only from 01:00 to 07:00 Mongolia time: at other times it answers 503 TAX_OFFICE_UNAVAILABLE with its reason. Core keeps none. ${asked}`,
    })
    .input(DayAsk.extend({ kind: EbarimtItcSaleKind.default('all') }))
    .output(z.object({ bills: z.array(EbarimtItcSale) })),
};
