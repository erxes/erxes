import { type Db, products } from '@erxes/core-db';
import { fromDecimal } from '@erxes/plugin-sdk/integrations';
import { and, isNotNull, ne } from 'drizzle-orm';
import { localDay } from '~/lib/orgTime';
import { inOrder } from '~/lib/sequence';
import { logger } from '~/logger';
import { activeExchangeRate } from '~/modules/exchangeRates/exchangeRates.service';
import { updateProduct } from '~/modules/products/products.service';
import { decimal, emptyPlan, orgMoney, type Plan } from './plan';
import { pickPrice, type Price } from './prices';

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
 * Products' prices against the sales prices: each coded product's price picked
 * by the price priority (3.x's `getPrice`), in the organisation's currency by
 * its exchange rates. Only updates; a product the list prices nothing for, or
 * in a currency without a rate, is left out.
 */
export const planPrices = async (tx: Db, rows: Price[], priority: string[]): Promise<Plan> => {
  const plan = emptyPlan();
  const { currency, timezone } = await orgMoney(tx);
  const today = localDay(timezone);
  const byItem = byItemOf(rows);
  const rates = new Map<string, number | null>();

  const rateOf = async (rateCurrency: string) => {
    if (!rates.has(rateCurrency)) {
      const rate = await activeExchangeRate(tx, { rateCurrency, date: new Date().toISOString() });

      rates.set(rateCurrency, rate?.rate ?? null);
    }

    return rates.get(rateCurrency) ?? null;
  };

  const existing = await tx
    .select({ id: products.id, code: products.code, name: products.name, price: products.price })
    .from(products)
    .where(and(isNotNull(products.code), ne(products.status, 'archived')));

  await inOrder(existing, async (product) => {
    const code = product.code ?? '';
    const picked = pickPrice(byItem.get(code.toLowerCase()) ?? [], priority, today);

    if (!picked) return;

    const foreign = picked.currency && picked.currency !== currency ? picked.currency : null;
    const rate = foreign ? await rateOf(foreign) : 1;

    if (rate === null) {
      log.warn({ code, currency: foreign }, 'No exchange rate for a Microsoft Dynamics price');

      return;
    }

    const price = fromDecimal(String(picked.amount * rate), currency);

    if (price === product.price) {
      plan.matched += 1;

      return;
    }

    plan.update.push({
      row: {
        code,
        name: product.name,
        id: product.id,
        msd: { price: decimal(price, currency), listed: picked.amount, currency: picked.currency },
        erxes: { price: decimal(product.price, currency) },
      },
      apply: (into) => updateProduct(into, product.id, { price }),
    });
  });

  return plan;
};
