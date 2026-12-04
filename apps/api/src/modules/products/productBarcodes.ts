import { type Db, productBarcodes } from '@erxes/core-db';
import { and, eq, inArray, ne, type SQL, sql } from 'drizzle-orm';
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

/** Another product that has one of the barcodes, and which of them it has. */
export const barcodeOwner = async (client: Db, barcodes: string[], self?: string) => {
  const rows = await client
    .select({ productId: productBarcodes.productId, barcode: productBarcodes.barcode })
    .from(productBarcodes)
    .where(
      and(
        inArray(productBarcodes.barcode, barcodes),
        self ? ne(productBarcodes.productId, self) : undefined,
      ),
    );

  const [first] = rows;

  if (!first) return null;

  return {
    id: first.productId,
    values: rows.filter((row) => row.productId === first.productId).map((row) => row.barcode),
  };
};

/**
 * Gives the product these barcodes, in this order. The unique key
 * (`core_product_barcodes_org_barcode_key`) holds when two saves race.
 */
export const setProductBarcodes = async (client: Db, productId: string, barcodes: string[]) => {
  await client.delete(productBarcodes).where(eq(productBarcodes.productId, productId));

  if (!barcodes.length) return;

  await client
    .insert(productBarcodes)
    .values(barcodes.map((barcode, position) => ({ productId, barcode, position })));
};
