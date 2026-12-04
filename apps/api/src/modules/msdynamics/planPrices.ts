import { type Db, products } from '@erxes/core-db';
import { fromDecimal } from '@erxes/plugin-sdk/integrations';
import { and, isNotNull, ne } from 'drizzle-orm';
import { localDay } from '~/lib/orgTime';
import { logger } from '~/logger';
import { activeExchangeRate } from '~/modules/exchangeRates/exchangeRates.service';
import { updateProduct } from '~/modules/products/products.service';
import { decimal, emptyPlan, orgMoney, type Plan } from './plan';
import { amountOf, pickPrice, type Price } from './prices';

const log = logger.child({ component: 'msdynamics' });

/** The price rows by item number, case aside. */
const byItemOf = (rows: Price[]) => {
  const byItem = new Map<string, Price[]>();

  for (const row of rows) {
    const itemNo = row.Item_No.toLowerCase();

    byItem.set(itemNo, [...(byItem.get(itemNo) ?? []), row]);
  }

  return byItem;
};

/**
 * What a price is worth in the organisation's currency, by today's exchange
 * rates; null for a currency without a rate.
 */
const worthOf = async (tx: Db, rows: Price[], currency: string) => {
  const foreign = [
    ...new Set(
      rows.flatMap((row) =>
        row.Currency_Code && row.Currency_Code !== currency ? row.Currency_Code : [],
      ),
    ),
  ];

  const rates = new Map(
    await Promise.all(
      foreign.map(
        async (rateCurrency) =>
          [
            rateCurrency,
            (await activeExchangeRate(tx, { rateCurrency, date: new Date().toISOString() }))
              ?.rate ?? null,
          ] as const,
      ),
    ),
  );

  const missing = foreign.filter((code) => rates.get(code) === null);

  if (missing.length) {
    log.warn({ currencies: missing }, 'No exchange rate for Microsoft Dynamics prices');
  }

  return (price: Price) => {
    const code = price.Currency_Code;

    if (!code || code === currency) return amountOf(price);

    const rate = rates.get(code) ?? null;

    return rate === null ? null : amountOf(price) * rate;
  };
};

/**
 * Products' prices against the sales prices: each coded product's price picked
 * by the price priority (3.x's `getPrice`), compared and kept in the
 * organisation's currency by its exchange rates. Only updates; a product the
 * list prices nothing for is left out, and so is a price in a currency without
 * a rate.
 */
export const planPrices = async (tx: Db, rows: Price[], priority: string[]): Promise<Plan> => {
  const plan = emptyPlan();
  const { currency, timezone } = await orgMoney(tx);
  const today = localDay(timezone);
  const byItem = byItemOf(rows);
  const worth = await worthOf(tx, rows, currency);

  const existing = await tx
    .select({ id: products.id, code: products.code, name: products.name, price: products.price })
    .from(products)
    .where(and(isNotNull(products.code), ne(products.status, 'archived')));

  for (const product of existing) {
    const code = product.code ?? '';
    const picked = pickPrice(byItem.get(code.toLowerCase()) ?? [], priority, today, worth);

    if (!picked) continue;

    const price = fromDecimal(String(picked.amount), currency);

    if (price === product.price) {
      plan.matched += 1;

      continue;
    }

    plan.update.push({
      row: {
        code,
        name: product.name,
        id: product.id,
        msd: { price: decimal(price, currency), listed: picked.listed, currency: picked.currency },
        erxes: { price: decimal(product.price, currency) },
      },
      apply: (into) => updateProduct(into, product.id, { price }),
    });
  }

  return plan;
};
