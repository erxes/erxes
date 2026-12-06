import { z } from 'zod';

/** A line of Business Central's sales price list: an item's price for a sales code, maybe in a currency, maybe for a time. */
export const Price = z.object({
  Item_No: z.string().trim().min(1).max(200),
  Sales_Code: z.string().trim().nullish(),
  Unit_Price: z.number().nonnegative().nullish(),
  /** MSM's page: the price with city tax and VAT, when it differs from `Unit_Price`. */
  Price_Inc_CityTax_and_VAT: z.number().nonnegative().nullish(),
  Currency_Code: z.string().trim().nullish(),
  Starting_Date: z.string().nullish(),
  Ending_Date: z.string().nullish(),
  /** The quantity the price starts at: above 1, a bulk price. */
  Minimum_Quantity: z.number().nonnegative().nullish(),
});

export type Price = z.output<typeof Price>;

/** Business Central's empty date. */
const NO_DATE = '0001-01-01';

const dated = (day: string | null | undefined) => Boolean(day) && day !== NO_DATE;

/** The price with taxes when the page gives one (0 is none, as in 3.x), else the unit price. */
export const amountOf = (price: Price) => {
  const withTaxes = price.Price_Inc_CityTax_and_VAT ?? 0;

  return withTaxes > 0 ? withTaxes : (price.Unit_Price ?? 0);
};

/**
 * The cheapest price by what it is worth in the organisation's currency; a
 * price with an end date (a campaign) before any without, and a price for one
 * item before a bulk price.
 */
const cheapest = (prices: Price[], worth: (price: Price) => number) => {
  const single = prices.filter((price) => (price.Minimum_Quantity ?? 0) <= 1);
  const forOne = single.length ? single : prices;
  const campaigns = forOne.filter((price) => dated(price.Ending_Date));
  const pool = campaigns.length ? campaigns : forOne;

  return pool.reduce((best, price) => (worth(price) <= worth(best) ? price : best));
};

/** The sales codes a price is taken from, first first, from the connection's comma-separated list. */
export const priorityOf = (list: string | undefined) =>
  (list ?? '')
    .split(',')
    .map((code) => code.trim())
    .filter(Boolean);

/**
 * 3.x's `getPrice`: of an item's prices in force on `today` (`YYYY-MM-DD`), those of
 * the first sales code in `priority` that has any, else those of no listed code;
 * the cheapest of them. `worth` is a price in the organisation's currency, null
 * when its currency has no exchange rate (left out). Null when none is in force.
 * The currency is null for the organisation's own (Business Central leaves it empty).
 */
export const pickPrice = (
  prices: Price[],
  priority: string[],
  today: string,
  worth: (price: Price) => number | null,
) => {
  const valued = prices.flatMap((price) => {
    const value = worth(price);

    return value === null ? [] : [{ price, value }];
  });

  const active = valued
    .filter(
      ({ price }) =>
        !(dated(price.Starting_Date) && String(price.Starting_Date).slice(0, 10) > today) &&
        !(dated(price.Ending_Date) && String(price.Ending_Date).slice(0, 10) < today),
    )
    .map(({ price }) => price);

  const listed = priority
    .map((code) => active.filter((price) => price.Sales_Code === code))
    .find((group) => group.length);

  const pool = listed ?? active.filter((price) => !priority.includes(price.Sales_Code ?? ''));

  if (!pool.length) return null;

  const values = new Map(valued.map(({ price, value }) => [price, value]));
  const price = cheapest(pool, (row) => values.get(row) ?? 0);

  return {
    amount: values.get(price) ?? 0,
    listed: amountOf(price),
    currency: price.Currency_Code || null,
  };
};

/** The price page's `$filter` for the priority's sales codes and the price for everyone (empty code). */
export const priceFilter = (priority: string[]) =>
  [...priority, ''].map((code) => `Sales_Code eq '${code.replaceAll("'", "''")}'`).join(' or ');
