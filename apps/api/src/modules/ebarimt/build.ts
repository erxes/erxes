import { type EBARIMT_TAX_TYPES, PAYMENT_METHODS } from '@erxes/core-db/enums';
import type { EbarimtTaxRule, InvoiceLine, MethodShare, ebarimtSettings } from '@erxes/core-db';

// Builds the PosAPI 3.0 receipt for an invoice. Core keeps money in the
// smallest unit; PosAPI takes tögrög, so amounts are divided by 100 only here.

type Settings = typeof ebarimtSettings.$inferSelect;

type TaxType = (typeof EBARIMT_TAX_TYPES)[number];

type Method = (typeof PAYMENT_METHODS)[number];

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
  /** The product's category and every category above it. */
  categoryPath: string[];
}

export interface BuildInput {
  /** The invoice's lines, cut down to what is still paid. */
  lines: InvoiceLine[];
  settings: Settings;
  products: Map<string, ProductInfo>;
  buyer: Buyer;
  /** When the sale was paid: an earlier month is reported in that month. */
  paidAt: Date;
  /** The bill this receipt replaces. */
  inactiveId: string | null;
  /**
   * How it was paid, each method's share cut down to what is still paid: cash goes to PosAPI as
   * `CASH`; what loyalty points paid (`points`) by the config's `pointsAs`.
   */
  payments: { method: Method; amount: number }[];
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
 * `part` cut from `amounts` in proportion, none more than its amount: each rounded down, then
 * one unit more for the largest remainders (the first of equal ones first).
 */
const cutShares = (amounts: number[], part: number) => {
  const whole = BigInt(amounts.reduce((total, amount) => total + amount, 0));

  if (whole === 0n) return amounts.map(() => 0);

  const exact = amounts.map((amount) => BigInt(amount) * BigInt(part));
  const cuts = exact.map((value) => Number(value / whole));
  const rest = part - cuts.reduce((total, cut) => total + cut, 0);

  const largest = exact
    .map((value, index) => ({ index, remainder: value % whole }))
    .toSorted((a, b) =>
      a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
    )
    .slice(0, rest)
    .map(({ index }) => index);

  return cuts.map((cut, index) => cut + (largest.includes(index) ? 1 : 0));
};

/**
 * The methods that paid what the invoice keeps (`kept.amount`, of which loyalty points pay
 * `kept.points`): the money's methods cut in proportion like the lines, in a fixed order (cash,
 * card, transfer) so the last one's rounding doesn't depend on the order they were sent in, an
 * invoice paid one way being that method for all its money; then what points still pay.
 */
export const paymentsFor = (
  invoice: { method: Method; methodSplit: MethodShare[] | null },
  kept: { amount: number; points: number },
): BuildInput['payments'] => {
  const money = kept.amount - kept.points;

  const split: BuildInput['payments'] =
    invoice.methodSplit ??
    (invoice.method === 'points' ? [] : [{ method: invoice.method, amount: money }]);

  const shares = split.toSorted(
    (a, b) => PAYMENT_METHODS.indexOf(a.method) - PAYMENT_METHODS.indexOf(b.method),
  );

  const cuts = scaledShares(
    shares.map((share) => share.amount),
    shares.reduce((total, share) => total + share.amount, 0),
    money,
  );

  return [
    ...shares.map(({ method }, index) => ({ method, amount: cuts[index] ?? 0 })),
    { method: 'points' as const, amount: kept.points },
  ].filter((share) => share.amount > 0);
};

const ruleFor = (rules: EbarimtTaxRule[], productId: string | null, path: string[]) =>
  productId
    ? rules.find(
        (rule) =>
          rule.productIds.includes(productId) || rule.categoryIds.some((id) => path.includes(id)),
      )
    : undefined;

interface Item {
  /** The line, less its share of what points paid when they go on as a discount (`bonus`). */
  line: InvoiceLine;
  bonus: number;
  product: ProductInfo | null;
  taxType: TaxType;
  taxCode: string | null;
  /** The line's taxes in the smallest unit, unrounded. */
  vat: number;
  cityTax: number;
}

/** PosAPI's tax type for each of an invoice line's tax categories. */
const TAX_TYPE_OF = {
  standard: 'VAT_ABLE',
  zero: 'VAT_ZERO',
  exempt: 'VAT_FREE',
  outside: 'NOT_SEND',
} as const satisfies Record<NonNullable<InvoiceLine['tax']>['category'], TaxType>;

/**
 * How the line is taxed: the organisation's rule for its product or
 * category first (the merchant's own setting), then what the plugin said
 * on the line, else VAT.
 */
const taxOf = (input: BuildInput, line: InvoiceLine, product: ProductInfo | null) => {
  const rule = ruleFor(input.settings.rules, line.productId, product?.categoryPath ?? []);

  if (rule) return { taxType: rule.taxType, taxCode: rule.taxCode };

  if (line.tax) return { taxType: TAX_TYPE_OF[line.tax.category], taxCode: line.tax.code ?? null };

  return { taxType: 'VAT_ABLE' as const, taxCode: null };
};

const itemOf = (input: BuildInput, { line, bonus }: Pick<Item, 'line' | 'bonus'>): Item => {
  const product = (line.productId && input.products.get(line.productId)) || null;
  const { taxType, taxCode } = taxOf(input, line, product);
  const taxed = taxType === 'VAT_ABLE';
  const vatPercent = taxed ? input.settings.vatPercent : 0;
  const cityTaxPercent = taxed ? input.settings.cityTaxPercent : 0;
  // Prices include the taxes: each tax is its share of the price, left unrounded.
  const whole = 100 + vatPercent + cityTaxPercent;

  return {
    line,
    bonus,
    product,
    taxType,
    taxCode,
    vat: (line.amount * vatPercent) / whole,
    cityTax: (line.amount * cityTaxPercent) / whole,
  };
};

/**
 * The lines and payments the receipt lists. With `pointsAs: discount`, what points paid comes
 * off the lines before tax, each line its share (`bonus`), and points pay nothing on the
 * receipt; with `payment`, they pay as a non-cash payment and VAT is on the whole sale.
 */
const withPoints = (input: BuildInput) => {
  const points = input.payments
    .filter((payment) => payment.method === 'points')
    .reduce((total, payment) => total + payment.amount, 0);

  if (input.settings.pointsAs !== 'discount' || points === 0) {
    return { lines: input.lines.map((line) => ({ line, bonus: 0 })), payments: input.payments };
  }

  const cuts = cutShares(
    input.lines.map((line) => line.amount),
    points,
  );

  return {
    lines: input.lines.map((line, index) => {
      const bonus = cuts[index] ?? 0;

      return { line: { ...line, amount: line.amount - bonus }, bonus };
    }),
    payments: input.payments.filter((payment) => payment.method !== 'points'),
  };
};

const posItem = ({ line, bonus, product, taxCode, vat, cityTax }: Item, settings: Settings) => {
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
    totalBonus: toTugrik(bonus),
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
 * a gateway, card terminal, transfer or points paying as a payment is
 * non-cash (`PAYMENT_CARD`).
 */
export const buildReceipt = (input: BuildInput) => {
  const { lines, payments } = withPoints(input);

  const items = lines
    .filter(({ line }) => line.amount > 0)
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
      payments: paidParts(payments, totals.totalAmount).map((payment) => ({
        code: payment.method === 'cash' ? 'CASH' : 'PAYMENT_CARD',
        exchangeCode: '',
        status: 'PAID',
        paidAmount: toTugrik(payment.amount),
      })),
    },
  };
};

export type BuiltReceipt = NonNullable<ReturnType<typeof buildReceipt>>;
