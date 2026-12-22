/** eBarimt (Mongolia's tax receipts) lists, kept with `./enums` (which re-exports them). */

/** Whether paid invoices get receipts: `active`, or `disabled` with the settings kept. */
export const EBARIMT_STATUSES = ['active', 'disabled'] as const;

/** How PosAPI taxes a line: with VAT, VAT-free, 0% VAT, or left off the receipt. */
export const EBARIMT_TAX_TYPES = ['VAT_ABLE', 'VAT_FREE', 'VAT_ZERO', 'NOT_SEND'] as const;

/** A product rule sets the lines' VAT (`vat`: tax type and code) or their city tax (`ctax`: percent). */
export const EBARIMT_RULE_KINDS = ['vat', 'ctax'] as const;

/** `put` issues (or replaces) a receipt; `return` cancels one. */
export const EBARIMT_RECEIPT_KINDS = ['put', 'return'] as const;

/**
 * `unconfirmed`: a put PosAPI may have issued without answering. It is never sent again on its
 * own, since a second try could bill the sale twice; staff check the eBarimt portal first.
 */
export const EBARIMT_RECEIPT_STATUSES = ['pending', 'success', 'failed', 'unconfirmed'] as const;

/** A receipt for a person (B2C) or a company (B2B, with its tax number). */
export const EBARIMT_BUYER_TYPES = ['B2C_RECEIPT', 'B2B_RECEIPT'] as const;

/**
 * The parts of a printed receipt, in their default order: the merchant, the
 * header text, the bill (number and date), the buyer, the lines, the totals,
 * the QR code, the lottery number and the footer text.
 */
export const EBARIMT_PRINT_BLOCKS = [
  'merchant',
  'header',
  'bill',
  'buyer',
  'lines',
  'totals',
  'qr',
  'lottery',
  'footer',
] as const;

/**
 * How a config sends what loyalty points paid of an invoice (`pointsAmount`): as a non-cash
 * payment, with tax on the whole sale, or as a discount off the lines before tax.
 */
export const EBARIMT_POINTS_AS = ['payment', 'discount'] as const;

/** The receipt printer's paper: 58 mm or 80 mm rolls, or A4. */
export const EBARIMT_PAPER_SIZES = ['58mm', '80mm', 'a4'] as const;

/**
 * Where a config looks companies up (`getTinInfo`, `getInfo`) unless set otherwise: Erkhet's
 * bridge to the tax office, which also answers servers outside Mongolia.
 */
export const EBARIMT_TAXPAYER_URL = 'https://ebarimt-bridge.erkhet.biz';

/**
 * The tax office's sign-in (ITC's Keycloak realm) and eBarimt API a config's purchases and sales
 * come from: the live ones, and the test ones with the tax office's test user and key.
 */
export const EBARIMT_ITC_ENVIRONMENTS = {
  production: {
    authUrl: 'https://auth.itc.gov.mn/auth/realms/ITC',
    apiUrl: 'https://api.ebarimt.mn',
  },
  staging: {
    authUrl: 'https://st.auth.itc.gov.mn/auth/realms/Staging',
    apiUrl: 'https://st-api.ebarimt.mn',
  },
} as const;

/** The zone eBarimt writes its dates and counts its days in. */
export const EBARIMT_TIME_ZONE = 'Asia/Ulaanbaatar';

/**
 * Which of a company's sales bills eBarimt lists (`getSalesTotalData`'s `status`, by position):
 * every bill, the ones to businesses, to people (with a lottery), invoices, and batch heads.
 */
export const EBARIMT_ITC_SALE_KINDS = ['all', 'b2b', 'b2c', 'invoice', 'batch'] as const;
