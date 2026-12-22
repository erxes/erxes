import { PRODUCT_KINDS, PRODUCT_STATUSES, STOCK_TRACKINGS } from '../enums';
import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { inList, orgIdColumn, pgTable } from '../table';
import { createdAt, updatedAt } from './common';
import { organizations } from './organizations';

/**
 * Another unit the product is counted in, and how many of the product's own unit one of it
 * holds: a box of 12 pieces is `{ unit: 'box', ratio: 12 }`, 500 g of a kilogram product is
 * `{ unit: 'g', ratio: 0.001 }`.
 */
export interface ProductSubUnit {
  unit: string;
  ratio: number;
}

/** Groups of products, nested by `parentId`. */
export const productCategories = pgTable(
  'product_categories',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    name: text().notNull(),
    /** The organisation's own code (3.x's category code), unique when set. */
    code: text(),
    parentId: text(),
    createdBy: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('core_product_categories_org_id_id_key').on(table.orgId, table.id),
    uniqueIndex('core_product_categories_org_code_key')
      .on(table.orgId, sql`lower(${table.code})`)
      .where(sql`${table.code} IS NOT NULL`),
    // Only a category without a code is known by its name, so only those keep it unique.
    uniqueIndex('core_product_categories_org_parent_name_key')
      .on(table.orgId, sql`coalesce(${table.parentId}, '')`, sql`lower(${table.name})`)
      .where(sql`${table.code} IS NULL`),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_product_categories_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.parentId],
      foreignColumns: [table.orgId, table.id],
      name: 'core_product_categories_parent_fkey',
    }),
  ],
);

/**
 * The organisation's one catalog of goods and services, shared by every
 * plugin (sales, e-commerce, PMS, TMS …). `plugins` lists the plugins that
 * use a product: each sees its own by default. Its stock by branch and
 * department is `productInventories`. What only one plugin needs (storefront
 * pages, delivery rules) stays in that plugin's tables, keyed by the product id. Products are archived, never deleted: orders and
 * invoices keep pointing at them. Prices are integers in the currency's
 * smallest unit (cents: $12.50 → 1250), like invoices.
 */
export const products = pgTable(
  'products',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    kind: text({ enum: PRODUCT_KINDS }).notNull(),
    status: text({ enum: PRODUCT_STATUSES }).default('active').notNull(),
    name: text().notNull(),
    /** A shorter name for receipts and small screens. */
    shortName: text(),
    /** The organisation's own code (SKU), unique when set. */
    code: text(),
    /**
     * The first of `core_product_barcodes`, written with it for API images from before that
     * table, which read this column while a deploy rolls or after a rollback. Nothing reads it
     * now; a later migration drops it.
     */
    barcode: text(),
    categoryId: text(),
    description: text(),
    /** `pcs`, `kg`, `night`, `km` … */
    unit: text().default('pcs').notNull(),
    /** Other units it is counted in, each with how many of `unit` one holds. */
    subUnits: jsonb().$type<ProductSubUnit[]>().default([]).notNull(),
    /** `lot` and `serial` stock moves name a lot (a batch with its expiry, or one unit's serial). */
    stockTracking: text({ enum: STOCK_TRACKINGS }).default('none').notNull(),
    price: bigint({ mode: 'number' }).default(0).notNull(),
    /** ISO 4217; the organisation's currency when the product was made. */
    currency: text().notNull(),
    /** Files in core's storage; the first is the main image. */
    imageIds: text()
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    /** For shipping: grams and millimetres. */
    weightGrams: integer(),
    lengthMm: integer(),
    widthMm: integer(),
    heightMm: integer(),
    /**
     * A variant points at the item it is a variant of (size M of a T-shirt), one level deep.
     * Each variant is its own product, with its own code, barcode and price.
     */
    parentId: text(),
    /** What sets a variant apart, by option name: `{ Size: 'M', Color: 'Red' }`. */
    variantOptions: jsonb().$type<Record<string, string>>().default({}).notNull(),
    plugins: text()
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    createdBy: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archivedAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('core_products_org_id_id_key').on(table.orgId, table.id),
    uniqueIndex('core_products_org_code_key')
      .on(table.orgId, sql`lower(${table.code})`)
      .where(sql`${table.code} IS NOT NULL`),
    // Newest first, as search reads products, so a page reads it instead of sorting.
    index('core_products_org_created_idx').on(table.orgId, table.createdAt.desc(), table.id.desc()),
    // In the list's order (those without a code last, by code in code point order, then id), so a
    // page reads its range instead of sorting or skipping the rows before it.
    index('core_products_org_code_idx').on(
      table.orgId,
      sql`((${table.code} collate "C") is null)`,
      sql`${table.code} collate "C"`,
      table.id,
    ),
    // Search: "contains" on the names and the code. Each branch of the search has an index, so
    // Postgres ORs them instead of reading every product.
    index('core_products_name_trgm_idx').using('gin', table.name.op('gin_trgm_ops')),
    index('core_products_short_name_trgm_idx').using('gin', table.shortName.op('gin_trgm_ops')),
    index('core_products_code_trgm_idx').using('gin', table.code.op('gin_trgm_ops')),
    index('core_products_org_category_idx').on(table.orgId, table.categoryId),
    index('core_products_org_parent_idx')
      .on(table.orgId, table.parentId)
      .where(sql`${table.parentId} IS NOT NULL`),
    index('core_products_plugins_idx').using('gin', table.plugins),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_products_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.categoryId],
      foreignColumns: [productCategories.orgId, productCategories.id],
      name: 'core_products_category_fkey',
    }),
    foreignKey({
      columns: [table.orgId, table.parentId],
      foreignColumns: [table.orgId, table.id],
      name: 'core_products_parent_fkey',
    }),
    check('core_products_parent_check', sql`${table.parentId} <> ${table.id}`),
    check('core_products_kind_check', inList(table.kind, PRODUCT_KINDS)),
    check('core_products_status_check', inList(table.status, PRODUCT_STATUSES)),
    check('core_products_stock_tracking_check', inList(table.stockTracking, STOCK_TRACKINGS)),
    check('core_products_price_check', sql`${table.price} >= 0`),
    check(
      'core_products_size_check',
      sql`coalesce(${table.weightGrams}, 0) >= 0 AND coalesce(${table.lengthMm}, 0) >= 0 AND coalesce(${table.widthMm}, 0) >= 0 AND coalesce(${table.heightMm}, 0) >= 0`,
    ),
  ],
);

/**
 * The barcodes a product is sold under, in its order: the first is the one a receipt shows.
 * Packs or flavours that share the product's stock and price are more barcodes on it; a version
 * with its own stock or price is a variant (`parentId`). A product has each barcode once; two
 * products may share one, as goods kept apart by unit or for the books.
 */
export const productBarcodes = pgTable(
  'product_barcodes',
  {
    orgId: orgIdColumn(),
    productId: text().notNull(),
    barcode: text().notNull(),
    /** 0 for the first. */
    position: integer().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.productId, table.position], name: 'core_product_barcodes_pkey' }),
    unique('core_product_barcodes_product_barcode_key').on(table.productId, table.barcode),
    index('core_product_barcodes_org_barcode_idx').on(table.orgId, table.barcode),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_product_barcodes_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.productId],
      foreignColumns: [products.orgId, products.id],
      name: 'core_product_barcodes_product_fkey',
    }).onDelete('cascade'),
  ],
);

/**
 * A product's stock in one branch and department (3.x's `product.inventories`): one row per
 * product and place, null standing for no branch or no department. The plugin that keeps the
 * stock (accounting) writes it; sales, POS and loyalty read it. A row exists once stock was
 * written for the place, so a product without rows has no stock tracking, which is not the same
 * as sold out. A null amount was never set, or set to 0 (3.x unset it), and counts as 0.
 */
export const productInventories = pgTable(
  'product_inventories',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    productId: text().notNull(),
    branchId: text(),
    departmentId: text(),
    /** How many are in stock, in the product's unit. */
    remainder: doublePrecision(),
    /** Ordered in, not yet received. */
    soonIn: doublePrecision(),
    /** Promised out, not yet sent. */
    soonOut: doublePrecision(),
    updatedAt: updatedAt(),
  },
  (table) => [
    // One row per place; no branch and no department count as one place each.
    unique('core_product_inventories_org_place_key')
      .on(table.orgId, table.productId, table.branchId, table.departmentId)
      .nullsNotDistinct(),
    index('core_product_inventories_org_branch_idx').on(
      table.orgId,
      table.branchId,
      table.departmentId,
    ),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_product_inventories_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.productId],
      foreignColumns: [products.orgId, products.id],
      name: 'core_product_inventories_product_fkey',
    }).onDelete('cascade'),
  ],
);
