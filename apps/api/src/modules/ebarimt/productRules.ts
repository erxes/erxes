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
  'kind' | 'productIds' | 'categoryIds' | 'taxType' | 'taxCode' | 'taxPercent'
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
 * stays on its own line. Lines keep their order; a pair takes its main line's place. Only lines
 * taxed alike pair (`taxedAlike`): the pair is taxed as its main product, so a VAT-free or
 * left-off sub product stays on its own line and keeps its tax.
 */
export const combineGroups = (
  lines: InvoiceLine[],
  groups: ProductGroup[],
  taxedAlike: (main: InvoiceLine, sub: InvoiceLine) => boolean,
) => {
  let rest: Entry[] = lines.map((line) => ({ line, pairs: [] }));

  for (const group of groups) {
    // Lines of one product may repeat: pair until either product has none left taxed alike.
    for (let next = pairOnce(rest, group, taxedAlike); next;) {
      rest = next;
      next = pairOnce(rest, group, taxedAlike);
    }
  }

  return rest.flatMap(({ line, pairs }) => [...pairs, ...(line.quantity > EPSILON ? [line] : [])]);
};

interface Entry {
  line: InvoiceLine;
  pairs: InvoiceLine[];
}

/**
 * The first main and sub line of the group still holding some and taxed alike, put together as
 * one pair on the main line; null when there is none.
 */
const pairOnce = (
  rest: Entry[],
  group: ProductGroup,
  taxedAlike: (main: InvoiceLine, sub: InvoiceLine) => boolean,
) => {
  const holding = (productId: string) =>
    rest.filter(({ line }) => line.productId === productId && line.quantity > EPSILON);

  const subs = holding(group.subProductId);
  let main: Entry | undefined;
  let sub: Entry | undefined;

  for (const each of holding(group.mainProductId)) {
    sub = subs.find((candidate) => taxedAlike(each.line, candidate.line));
    main = each;

    if (sub) break;
  }

  if (!main || !sub) return null;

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

  return rest.map((entry) => {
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
};

/** Where a product sits: the product a variant belongs to, and its categories nearest first. */
export interface ProductPlace {
  /** The product a variant is of (`parentId`); null for a product that is no variant. */
  parentId: string | null;
  /** The product's category, then each one above it up to the root. */
  categoryPath: string[];
}

/** A line with no product, or one core doesn't know: covered by no product or category rule. */
export const NOWHERE: ProductPlace = { parentId: null, categoryPath: [] };

/**
 * How close the rule is to the product: 0 when it lists the product, 1 when it lists the product
 * a variant is of, 2 for the product's own category, 3 for that category's parent and so on;
 * null when it doesn't cover it.
 */
const distanceOf = (rule: ProductRule, productId: string, place: ProductPlace) => {
  if (rule.productIds.includes(productId)) return 0;

  if (place.parentId && rule.productIds.includes(place.parentId)) return 1;

  const index = place.categoryPath.findIndex((id) => rule.categoryIds.includes(id));

  return index === -1 ? null : index + 2;
};

/**
 * The rule of `kind` closest to the product: a rule naming the product beats one naming the
 * product it is a variant of, which beats its category's, which beats its parent category's.
 * Saving refuses two rules of a kind on the same product or category for one config, so the
 * closest is one rule; rules moved from the configs' old lists may still tie, and the oldest
 * (first in `rules`) wins, as it did there.
 */
const closestRule = (
  rules: ProductRule[],
  kind: ProductRule['kind'],
  productId: string,
  place: ProductPlace,
) => {
  let closest: { rule: ProductRule; distance: number } | undefined;

  for (const rule of rules) {
    const distance = rule.kind === kind ? distanceOf(rule, productId, place) : null;

    if (distance !== null && (!closest || distance < closest.distance)) {
      closest = { rule, distance };
    }
  }

  return closest?.rule;
};

/** The `vat` and `ctax` rules that tax the product. */
const rulesFor = (rules: ProductRule[], productId: string | null, place: ProductPlace) => ({
  vat: productId ? closestRule(rules, 'vat', productId, place) : undefined,
  cityTax: productId ? closestRule(rules, 'ctax', productId, place) : undefined,
});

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
  place: ProductPlace,
): EbarimtLineTaxInfo | null => {
  const { vat, cityTax } = rulesFor(rules, line.productId, place);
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
