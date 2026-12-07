import type { EbarimtLineTaxInfo } from '@erxes/core-contract';
import type {
  EBARIMT_TAX_TYPES,
  ebarimtProductGroups,
  ebarimtProductRules,
  ebarimtSettings,
  InvoiceLine,
} from '@erxes/core-db';

export type TaxType = (typeof EBARIMT_TAX_TYPES)[number];

// How product groups and product rules shape a receipt's lines, before they are taxed.

/** What a rule decides by: the products it covers and the tax it sets. */
export type ProductRule = Pick<
  typeof ebarimtProductRules.$inferSelect,
  | 'kind'
  | 'productIds'
  | 'categoryIds'
  | 'excludeProductIds'
  | 'excludeCategoryIds'
  | 'taxType'
  | 'taxCode'
  | 'taxPercent'
>;

export type ProductGroup = Pick<
  typeof ebarimtProductGroups.$inferSelect,
  'mainProductId' | 'subProductId'
>;

/** `quantity` of a line: its amount's share, rounded to the smallest unit. */
const amountOf = (line: InvoiceLine, quantity: number) =>
  Math.round((line.amount * quantity) / line.quantity);

const EPSILON = 1e-9;

/**
 * Puts each group's main product and sub product on one line, in the groups' order: as many of
 * the pair as both lines hold, priced together, under the main product. What is left of either
 * stays on its own line. Lines keep their order; a pair takes its main line's place.
 */
export const combineGroups = (lines: InvoiceLine[], groups: ProductGroup[]) => {
  let rest = lines.map((line) => ({ line, pairs: [] as InvoiceLine[] }));

  for (const group of groups) {
    const main = rest.find(({ line }) => line.productId === group.mainProductId && line.quantity);
    const sub = rest.find(({ line }) => line.productId === group.subProductId && line.quantity);

    if (!main || !sub) continue;

    const quantity = Math.min(main.line.quantity, sub.line.quantity);
    const mainAmount = amountOf(main.line, quantity);
    const subAmount = amountOf(sub.line, quantity);

    main.pairs.push({
      ...main.line,
      quantity,
      unitPrice: main.line.unitPrice + sub.line.unitPrice,
      amount: mainAmount + subAmount,
    });

    const used = new Map([
      [main, mainAmount],
      [sub, subAmount],
    ]);

    rest = rest.map((entry) => {
      const amount = used.get(entry);

      if (amount === undefined) return entry;

      return {
        ...entry,
        line: {
          ...entry.line,
          quantity: entry.line.quantity - quantity,
          amount: entry.line.amount - amount,
        },
      };
    });
  }

  return rest.flatMap(({ line, pairs }) => [...pairs, ...(line.quantity > EPSILON ? [line] : [])]);
};

const overlaps = (a: string[], b: string[]) => a.some((value) => b.includes(value));

/** The rule covers the product: listed or in a listed category (or below), and not excluded. */
const covers = (rule: ProductRule, productId: string, categoryPath: string[]) =>
  (rule.productIds.includes(productId) || overlaps(rule.categoryIds, categoryPath)) &&
  !(rule.excludeProductIds.includes(productId) || overlaps(rule.excludeCategoryIds, categoryPath));

/** The oldest `vat` and `ctax` rules that cover the product. */
const rulesFor = (rules: ProductRule[], productId: string | null, categoryPath: string[]) => {
  const matching = productId ? rules.filter((rule) => covers(rule, productId, categoryPath)) : [];

  return {
    vat: matching.find((rule) => rule.kind === 'vat'),
    cityTax: matching.find((rule) => rule.kind === 'ctax'),
  };
};

type Settings = Pick<
  typeof ebarimtSettings.$inferSelect,
  'id' | 'hasVat' | 'vatPercent' | 'hasCityTax' | 'cityTaxPercent'
>;

/**
 * A config's base, the tax every line takes unless it is an exception: VAT when the merchant
 * pays it, city tax when the config charges it, each at its percent (0 % is a rate, not none).
 */
export const baseTaxOf = (settings: Settings) => ({
  ebarimtId: settings.id,
  hasVat: settings.hasVat,
  vatPercent: settings.hasVat ? settings.vatPercent : 0,
  hasCtax: settings.hasCityTax,
  ctaxPercent: settings.hasCityTax ? settings.cityTaxPercent : 0,
});

/** PosAPI's tax type for each of an invoice line's tax categories. */
const TAX_TYPE_OF = {
  standard: 'VAT_ABLE',
  zero: 'VAT_ZERO',
  exempt: 'VAT_FREE',
  outside: 'NOT_SEND',
} as const satisfies Record<NonNullable<InvoiceLine['tax']>['category'], TaxType>;

/**
 * How a line differs from its config: its `vat` rule (the merchant's own setting), else the
 * tax its plugin put on it, may take it off VAT (only a config with VAT has such exceptions) or
 * off the receipt (any config). A `ctax` rule gives a line still taxed a city tax, only on a
 * config without one: with one, every such line carries it.
 */
export const lineTaxOf = (
  settings: Settings,
  rules: ProductRule[],
  line: Pick<InvoiceLine, 'productId' | 'tax'>,
  categoryPath: string[],
): EbarimtLineTaxInfo | null => {
  const { vat, cityTax } = rulesFor(rules, line.productId, categoryPath);
  const taxType = vat?.taxType ?? (line.tax ? TAX_TYPE_OF[line.tax.category] : 'VAT_ABLE');
  const taxCode = vat ? vat.taxCode : (line.tax?.code ?? null);
  const base = baseTaxOf(settings);

  if (taxType === 'NOT_SEND' || (base.hasVat && taxType !== 'VAT_ABLE')) {
    return { taxType, taxCode, ctaxPercent: null };
  }

  if (!base.hasCtax && cityTax?.taxPercent) {
    return { taxType: null, taxCode: null, ctaxPercent: cityTax.taxPercent };
  }

  return null;
};
