import { isDeepStrictEqual } from 'node:util';
import { taxOfLine } from '@erxes/core-contract';
import { type PAYMENT_METHODS, RECORDED_PAYMENT_METHODS } from '@erxes/core-db/enums';
import type { InvoiceLine, MethodShare, ebarimtSettings } from '@erxes/core-db';
import {
  baseTaxOf,
  combineGroups,
  lineTaxOf,
  type ProductGroup,
  type ProductRule,
  type TaxType,
} from './productRules';

// Builds the PosAPI 3.0 receipt for an invoice. Core keeps money in the
// smallest unit; PosAPI takes tögrög, so amounts are divided by 100 only here.

type Settings = typeof ebarimtSettings.$inferSelect;

const toTugrik = (minor: number) => Math.round(minor) / 100;

/**
 * A tax in tögrög to four decimals. PosAPI checks each line's and each
 * sub-receipt's tax against its amount's share, so taxes go unrounded to the
 * möngö: rounded per line, a sub-receipt's lines would not add up to its own
 * share (25,000 and 5,000 give 2,727.28 for 30,000's 2,727.27). erxes 3 sent
 * them so.
 */
const toTugrikTax = (minor: number) => Math.round(minor * 100) / 10_000;

/** A GS1 barcode (EAN-8, UPC, EAN-13, GTIN-14, SSCC) whose check digit adds up. */
const isGs1Barcode = (barcode: string) => {
  if (![8, 12, 13, 14, 18].includes(barcode.length) || !/^\d+$/.test(barcode)) return false;

  const digits = barcode.slice(0, -1).split('').toReversed().map(Number);
  const total = digits.reduce((sum, digit, index) => sum + digit * (index % 2 === 0 ? 3 : 1), 0);

  return (10 - (total % 10)) % 10 === Number(barcode.slice(-1));
};

/** Who the receipt is for. */
export interface Buyer {
  type: 'B2C_RECEIPT' | 'B2B_RECEIPT';
  customerTin: string | null;
  customerName: string | null;
  consumerNo: string | null;
}

/** What the builder reads about a core product. */
export interface ProductInfo {
  code: string | null;
  /** Printed in place of the line's name when set. */
  shortName: string | null;
  barcode: string | null;
  unit: string;
  /** The product's category, then each one above it up to the root. */
  categoryPath: string[];
}

/** The lines' products, and the organisation's rules and groups for them. */
interface Catalog {
  products: Map<string, ProductInfo>;
  /** The product rules of the receipt's config: its own and every config's. */
  rules: ProductRule[];
  /** The active product groups of the lines' products, in order. */
  groups: ProductGroup[];
}

export interface BuildInput {
  /** The invoice's lines, cut down to what is still paid. */
  lines: InvoiceLine[];
  settings: Settings;
  /** What the products' lines go on the receipt by. */
  catalog: Catalog;
  buyer: Buyer;
  /** When the sale was paid: an earlier month is reported in that month. */
  paidAt: Date;
  /** The bill this receipt replaces. */
  inactiveId: string | null;
  /** How it was paid, each method's share cut down to what is still paid: cash goes to PosAPI as `CASH`. */
  payments: { method: (typeof PAYMENT_METHODS)[number]; amount: number }[];
  today?: Date;
}

/** Each of `amounts` (adding up to `whole`) cut to its share of `part`, rounded, the last taking the rounding. */
const scaledShares = (amounts: number[], whole: number, part: number) => {
  const ratio = part / whole;
  let left = part;

  return amounts.map((value, index) => {
    const share = index === amounts.length - 1 ? left : Math.round(value * ratio);

    left -= share;

    return share;
  });
};

/**
 * The invoice's lines for `amount` of its total (what is left after a
 * partial refund): each line's share, rounded, the last line taking the
 * rounding so they add up to `amount`.
 */
export const linesFor = (
  invoice: { amount: number; description: string; lines: InvoiceLine[] },
  amount: number,
): InvoiceLine[] => {
  const lines: InvoiceLine[] = invoice.lines.length
    ? invoice.lines
    : [
        {
          productId: null,
          name: invoice.description,
          quantity: 1,
          unitPrice: invoice.amount,
          amount: invoice.amount,
          plugin: null,
        },
      ];

  if (amount === invoice.amount) return lines;

  const shares = scaledShares(
    lines.map((line) => line.amount),
    invoice.amount,
    amount,
  );

  return lines.map((line, index) => {
    const share = shares[index] ?? 0;

    return { ...line, amount: share, unitPrice: Math.round(share / line.quantity) };
  });
};

/**
 * The methods that paid the invoice, for `amount` of its total: a split is cut in
 * proportion like the lines, in a fixed order (cash, card, transfer) so the last one's rounding
 * doesn't depend on the order it was sent in; an invoice paid one way is that method for it all.
 */
export const paymentsFor = (
  invoice: {
    amount: number;
    method: BuildInput['payments'][number]['method'];
    methodSplit: MethodShare[] | null;
  },
  amount: number,
): BuildInput['payments'] => {
  if (!invoice.methodSplit) return [{ method: invoice.method, amount }];

  const split = invoice.methodSplit.toSorted(
    (a, b) =>
      RECORDED_PAYMENT_METHODS.indexOf(a.method) - RECORDED_PAYMENT_METHODS.indexOf(b.method),
  );

  const shares = scaledShares(
    split.map((share) => share.amount),
    invoice.amount,
    amount,
  );

  return split
    .map(({ method }, index) => ({ method, amount: shares[index] ?? 0 }))
    .filter((share) => share.amount > 0);
};

interface Item {
  line: InvoiceLine;
  product: ProductInfo | null;
  taxType: TaxType;
  taxCode: string | null;
  /** The line's taxes in the smallest unit, unrounded. */
  vat: number;
  cityTax: number;
}

const productOf = (input: BuildInput, line: InvoiceLine) =>
  (line.productId && input.catalog.products.get(line.productId)) || null;

/** The line's exception to its config's tax, by the product rules, else the plugin's `tax`. */
const taxOf = (input: BuildInput, line: InvoiceLine) =>
  lineTaxOf(input.settings, input.catalog.rules, line, productOf(input, line)?.categoryPath ?? []);

const itemOf = (input: BuildInput, line: InvoiceLine): Item => {
  const product = productOf(input, line);
  const { settings } = input;
  const tax = taxOf(input, line);
  // The same as a plugin's accounting posting reads from the taxInfo it keeps.
  const { vatPercent, ctaxPercent } = taxOfLine(baseTaxOf(settings), tax);
  // Prices include the taxes: each tax is its share of the price, left unrounded.
  const whole = 100 + vatPercent + ctaxPercent;

  return {
    line,
    product,
    taxType: tax?.taxType ?? 'VAT_ABLE',
    taxCode: tax?.taxCode ?? null,
    vat: (line.amount * vatPercent) / whole,
    cityTax: (line.amount * ctaxPercent) / whole,
  };
};

const posItem = ({ line, product, taxCode, vat, cityTax }: Item, settings: Settings) => {
  const barcode = product?.barcode || line.barcode || '';
  const name = product?.shortName || line.name;

  return {
    name: product?.code ? `${product.code} - ${name}` : name,
    barCode: barcode,
    barCodeType: isGs1Barcode(barcode) ? 'GS1' : 'UNDEFINED',
    classificationCode: settings.classificationCode,
    ...(taxCode && { taxProductCode: taxCode }),
    measureUnit: product?.unit || 'ш',
    qty: line.quantity,
    unitPrice: toTugrik(line.unitPrice),
    totalBonus: 0,
    totalVAT: toTugrikTax(vat),
    totalCityTax: toTugrikTax(cityTax),
    totalAmount: toTugrik(line.amount),
    data: {},
  };
};

/** The payments cut to the receipt's total, which is less than what was paid when lines are left off (NOT_SEND). */
const paidParts = (payments: BuildInput['payments'], total: number) => {
  const paid = payments.reduce((all, payment) => all + payment.amount, 0);

  if (paid === total) return payments;

  const shares = scaledShares(
    payments.map((payment) => payment.amount),
    paid,
    total,
  );

  return payments
    .map(({ method }, index) => ({ method, amount: shares[index] ?? 0 }))
    .filter((payment) => payment.amount > 0);
};

const sum = (items: Item[], pick: (item: Item) => number) =>
  items.reduce((total, item) => total + pick(item), 0);

/**
 * The receipt PosAPI takes and its totals in the smallest unit; null when
 * every line is left off (NOT_SEND) or nothing is paid. Cash is `CASH`;
 * a gateway, card terminal or transfer is non-cash (`PAYMENT_CARD`).
 */
/**
 * `taxOf` for this receipt's lines, each product and plugin tax worked out once: pairing a
 * group compares many lines, and a line's quantity or amount never changes its tax.
 */
const taxOfLines = (input: BuildInput) => {
  const known = new Map<string, ReturnType<typeof taxOf>>();

  return (line: InvoiceLine) => {
    const key = JSON.stringify([line.productId, line.tax ?? null]);
    const tax = known.has(key) ? (known.get(key) ?? null) : taxOf(input, line);

    known.set(key, tax);

    return tax;
  };
};

export const buildReceipt = (input: BuildInput) => {
  const lineTax = taxOfLines(input);

  const items = combineGroups(input.lines, input.catalog.groups, (main, sub) =>
    isDeepStrictEqual(lineTax(main), lineTax(sub)),
  )
    .filter((line) => line.amount > 0)
    .map((line) => itemOf(input, line))
    .filter((item) => item.taxType !== 'NOT_SEND');

  if (!items.length) return null;

  const { settings, buyer } = input;
  const vat = sum(items, (item) => item.vat);
  const cityTax = sum(items, (item) => item.cityTax);

  // What core keeps, in whole smallest units.
  const totals = {
    totalAmount: sum(items, (item) => item.line.amount),
    totalVat: Math.round(vat),
    totalCityTax: Math.round(cityTax),
  };

  const today = input.today ?? new Date();

  const earlier =
    input.paidAt.getMonth() !== today.getMonth() ||
    input.paidAt.getFullYear() !== today.getFullYear();

  const byType = new Map<TaxType, Item[]>();

  for (const item of items) byType.set(item.taxType, [...(byType.get(item.taxType) ?? []), item]);

  return {
    totals,
    request: {
      totalAmount: toTugrik(totals.totalAmount),
      totalVAT: toTugrikTax(vat),
      totalCityTax: toTugrikTax(cityTax),
      districtCode: settings.districtCode,
      branchNo: settings.branchNo,
      merchantTin: settings.merchantTin,
      posNo: settings.posNo,
      type: buyer.type,
      ...(buyer.customerTin && { customerTin: buyer.customerTin }),
      ...(buyer.consumerNo && { consumerNo: buyer.consumerNo }),
      ...(earlier && { reportMonth: input.paidAt.toISOString().slice(0, 7) }),
      ...(input.inactiveId && { inactiveId: input.inactiveId }),
      data: {},
      receipts: [...byType].map(([taxType, group]) => ({
        merchantTin: settings.merchantTin,
        totalAmount: toTugrik(sum(group, (item) => item.line.amount)),
        totalVAT: toTugrikTax(sum(group, (item) => item.vat)),
        totalCityTax: toTugrikTax(sum(group, (item) => item.cityTax)),
        taxType,
        data: {},
        items: group.map((item) => posItem(item, settings)),
      })),
      payments: paidParts(input.payments, totals.totalAmount).map((payment) => ({
        code: payment.method === 'cash' ? 'CASH' : 'PAYMENT_CARD',
        exchangeCode: '',
        status: 'PAID',
        paidAmount: toTugrik(payment.amount),
      })),
    },
  };
};

export type BuiltReceipt = NonNullable<ReturnType<typeof buildReceipt>>;
