import { type Db, productBarcodes, products } from '@erxes/core-db';
import { eq, type SQL, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

/** A product's barcodes, in its order. */
const barcodeList = (productId: PgColumn) =>
  sql<string[]>`coalesce((
    select array_agg(${productBarcodes.barcode} order by ${productBarcodes.position})
    from ${productBarcodes} where ${productBarcodes.productId} = ${productId}
  ), '{}'::text[])`;

export const barcodesColumn = (productId: PgColumn) => barcodeList(productId).as('barcodes');

/** Every barcode, space separated, so a "contains" filter finds any of them. */
export const barcodesText = (productId: PgColumn) =>
  sql<string>`array_to_string(${barcodeList(productId)}, ' ')`;

/** A product's first barcode: the deprecated `barcode`, and the one a receipt shows. */
export const firstBarcode = (productId: PgColumn | SQL) =>
  sql<string | null>`(
    select ${productBarcodes.barcode} from ${productBarcodes}
    where ${productBarcodes.productId} = ${productId} and ${productBarcodes.position} = 0
  )`;

/**
 * Products with this barcode, for search. The barcode's product is looked up once, so the
 * search ORs it with the name and code indexes (8 ms over 100k products, where `exists` read
 * them all in 86 ms).
 */
export const hasBarcode = (productId: PgColumn, barcode: string) =>
  sql`${productId} = any(array(select ${productBarcodes.productId} from ${productBarcodes} where ${eq(productBarcodes.barcode, barcode)}))`;

/**
 * Whether another product not archived has one of this product's barcodes too, for the
 * "Duplicated barcodes" filter: the same goods kept apart by unit or for the books.
 */
export const duplicatedBarcodes = (productId: PgColumn) =>
  sql<boolean>`exists (
    select 1 from ${productBarcodes} mine
    join ${productBarcodes} theirs on theirs.barcode = mine.barcode and theirs.product_id <> mine.product_id
    join ${products} other on other.id = theirs.product_id and other.archived_at is null
    where mine.product_id = ${productId}
  )`;

/** Gives the product these barcodes, in this order; it has each once. */
export const setProductBarcodes = async (client: Db, productId: string, barcodes: string[]) => {
  await client.delete(productBarcodes).where(eq(productBarcodes.productId, productId));

  if (!barcodes.length) return;

  await client
    .insert(productBarcodes)
    .values(barcodes.map((barcode, position) => ({ productId, barcode, position })));
};
