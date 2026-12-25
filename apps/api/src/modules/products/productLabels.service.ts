import { LABELS_MAX, type ProductLabelSettings } from '@erxes/core-contract';
import { caller, type Db, productLabelSettings, products } from '@erxes/core-db';
import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { fail } from '~/http/errors';
import { oneRow } from '~/lib/rows';
import { unique } from '~/lib/contacts';
import { recordAudit } from '~/modules/audit/audit.service';
import { barcodesColumn } from './productBarcodes';

const DEFAULTS: ProductLabelSettings = {
  style: 'barcode',
  paper: 'roll',
  widthMm: 40,
  heightMm: 30,
  // The common 21 a page sheet: stickers of 63.5 × 38.1 mm.
  sheetColumns: 3,
  sheetRows: 7,
  sheetMarginTopMm: 15.1,
  sheetMarginSideMm: 7.2,
  sheetColumnGapMm: 2.5,
  sheetRowGapMm: 0,
  showName: true,
  showPrice: false,
  showCode: false,
};

const items = alias(products, 'items');

/**
 * What to print for these products, in the order asked, each once: an item with variants as its
 * active variants, with itself first when it has a barcode of its own.
 */
export const listLabels = async (client: Db, ids: string[]) => {
  const wanted = unique(ids);

  const rows = await client
    .select({
      id: products.id,
      parentId: products.parentId,
      name: products.name,
      code: products.code,
      price: products.price,
      currency: products.currency,
      variantOptions: products.variantOptions,
      barcodes: barcodesColumn(products.id),
      imageId: sql<string | null>`coalesce(${products.imageIds}[1], ${items.imageIds}[1])`,
    })
    .from(products)
    .leftJoin(items, eq(items.id, products.parentId))
    .where(
      or(
        inArray(products.id, wanted),
        and(inArray(products.parentId, wanted), eq(products.status, 'active')),
      ),
    )
    .orderBy(asc(products.code), asc(products.createdAt), asc(products.id))
    .limit(LABELS_MAX + 1);

  if (rows.length > LABELS_MAX) {
    throw fail(
      'LIMIT_EXCEEDED',
      `These products have more than ${LABELS_MAX} variants. Select fewer and print again.`,
    );
  }

  const byId = new Map(rows.map((row) => [row.id, row]));

  const labels = wanted.flatMap((id) => {
    const row = byId.get(id);
    const own = rows.filter((variant) => variant.parentId === id);

    return row && (row.barcodes.length || !own.length) ? [row, ...own] : own;
  });

  return { data: [...new Set(labels)] };
};

export const labelSettings = async (client: Db) => {
  const [saved] = await client.select().from(productLabelSettings).limit(1);

  return saved ?? DEFAULTS;
};

export const saveLabelSettings = async (client: Db, input: ProductLabelSettings) => {
  const values = { ...input, updatedBy: caller('user').userId, updatedAt: sql`now()` };

  const row = oneRow(
    await client
      .insert(productLabelSettings)
      .values(values)
      .onConflictDoUpdate({ target: productLabelSettings.orgId, set: values })
      .returning(),
  );

  await recordAudit(client, {
    action: 'product_labels.settings_changed',
    targetType: 'product_label_settings',
    targetId: 'settings',
    targetLabel: 'Barcode labels',
    metadata: { style: row.style, paper: row.paper },
  });

  return row;
};
