import { type Db, productCategories, products } from '@erxes/core-db';
import { fromDecimal } from '@erxes/plugin-sdk/integrations';
import { inArray, isNotNull } from 'drizzle-orm';
import {
  createProduct,
  setProductStatus,
  updateProduct,
} from '~/modules/products/products.service';
import type { Item, Source } from './catalog';
import { decimal, emptyPlan, orgMoney, type Plan } from './plan';

/** What a product keeps from its item; the category only when the organisation has one by that code. */
const productFields = (item: Item, currency: string, categoryId: string | undefined) => ({
  name: item.Description || item.No,
  kind: item.Type === 'Inventory' ? ('goods' as const) : ('service' as const),
  unit: item.Base_Unit_of_Measure?.toLowerCase() || 'pcs',
  ...(item.Unit_Price !== null &&
    item.Unit_Price !== undefined && { price: fromDecimal(String(item.Unit_Price), currency) }),
  ...(categoryId && { categoryId }),
});

type Fields = ReturnType<typeof productFields>;

/** The organisation's products with a code, not archived: what items are compared with. */
const codedProducts = (tx: Db) =>
  tx
    .select({
      id: products.id,
      code: products.code,
      name: products.name,
      kind: products.kind,
      unit: products.unit,
      price: products.price,
      categoryId: products.categoryId,
      status: products.status,
    })
    .from(products)
    .where(isNotNull(products.code));

type Existing = Awaited<ReturnType<typeof codedProducts>>[number];

const differs = (product: Existing, fields: Fields) =>
  product.status === 'archived' ||
  product.name !== fields.name ||
  product.kind !== fields.kind ||
  product.unit !== fields.unit ||
  (fields.price !== undefined && product.price !== fields.price) ||
  (fields.categoryId !== undefined && product.categoryId !== fields.categoryId);

/** Updates a product from its item; an archived one is restored first. */
const restoreAndUpdate = async (into: Db, product: Existing, fields: Fields) => {
  if (product.status === 'archived') await setProductStatus(into, product.id, 'active');

  return updateProduct(into, product.id, fields);
};

/**
 * Products against the items, by code (archived ones too): items without a
 * product, products that differ or were archived (restored on update), and
 * live products whose item is gone from Business Central, not just filtered
 * out (archived on delete). With `pricedByList` the prices check owns prices:
 * a new product starts at the item's price, an existing one keeps its own.
 */
export const planProducts = async (
  tx: Db,
  { items, known, pricedByList }: Extract<Source, { kind: 'products' }>,
): Promise<Plan> => {
  const plan = emptyPlan();
  const { currency } = await orgMoney(tx);
  const categoryCodes = [...new Set(items.flatMap((item) => item.Item_Category_Code || []))];

  const [existing, categories] = await Promise.all([
    codedProducts(tx),
    categoryCodes.length
      ? tx
          .select({ id: productCategories.id, code: productCategories.code })
          .from(productCategories)
          .where(inArray(productCategories.code, categoryCodes))
      : Promise.resolve([]),
  ]);

  const byCode = new Map(existing.map((product) => [product.code?.toLowerCase(), product]));
  const categoryByCode = new Map(categories.map((category) => [category.code, category.id]));
  const seen = new Set<string>();

  for (const item of items) {
    const code = item.No.toLowerCase();

    if (seen.has(code)) continue;

    seen.add(code);

    const made = productFields(item, currency, categoryByCode.get(item.Item_Category_Code ?? ''));
    const product = byCode.get(code);
    const { price: _listed, ...withoutPrice } = made;
    const fields = product && pricedByList ? withoutPrice : made;

    const msd = {
      name: fields.name,
      kind: fields.kind,
      unit: fields.unit,
      price: product && pricedByList ? null : (item.Unit_Price ?? null),
      category: item.Item_Category_Code ?? null,
    };

    if (!product) {
      plan.create.push({
        row: { code: item.No, name: fields.name, id: null, msd, erxes: null },
        apply: (into) => createProduct(into, { ...fields, code: item.No }),
      });
    } else if (differs(product, fields)) {
      plan.update.push({
        row: {
          code: item.No,
          name: fields.name,
          id: product.id,
          msd,
          erxes: {
            name: product.name,
            kind: product.kind,
            unit: product.unit,
            price: pricedByList ? null : decimal(product.price, currency),
          },
        },
        apply: (into) => restoreAndUpdate(into, product, fields),
      });
    } else {
      plan.matched += 1;
    }
  }

  plan.delete = existing
    .filter(
      (product) =>
        product.status !== 'archived' && product.code && !known.has(product.code.toLowerCase()),
    )
    .map((product) => ({
      row: {
        code: product.code ?? '',
        name: product.name,
        id: product.id,
        msd: null,
        erxes: { name: product.name, unit: product.unit, price: decimal(product.price, currency) },
      },
      // Archived, not removed: its sales and invoices keep it.
      apply: (into) => setProductStatus(into, product.id, 'archived'),
    }));

  return plan;
};
