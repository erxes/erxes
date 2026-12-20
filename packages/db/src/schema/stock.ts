import {
  bigint,
  date,
  doublePrecision,
  foreignKey,
  index,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import { orgIdColumn, pgTable } from '../table';
import { createdAt, updatedAt } from './common';
import { organizations } from './organizations';
import { products } from './products';

/**
 * A shelf, bin or room inside a place (a branch and a department, null for none), where a
 * move can put or take goods: `Shelf A3`. A move without one is in the place, on no shelf.
 */
export const stockLocations = pgTable(
  'stock_locations',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    branchId: text(),
    departmentId: text(),
    name: text().notNull(),
    /** What a scanner reads off the shelf label. */
    code: text(),
    createdBy: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archivedAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    unique('core_stock_locations_org_place_name_key')
      .on(table.orgId, table.branchId, table.departmentId, table.name)
      .nullsNotDistinct(),
    unique('core_stock_locations_org_code_key').on(table.orgId, table.code),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_stock_locations_org_id_fkey',
    }).onDelete('cascade'),
  ],
);

/**
 * A lot of a product: a batch received together, with its expiry, or for a `serial` product one
 * unit's serial number. Plugins name it by `number`; core makes the row the first time.
 */
export const stockLots = pgTable(
  'stock_lots',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    productId: text().notNull(),
    number: text().notNull(),
    /** The last day it may be sold; none never expires. */
    expiresOn: date({ mode: 'string' }),
    madeOn: date({ mode: 'string' }),
    /**
     * Since when it is on hold (a recall, a quality check): on hand, but not for sale and never
     * picked, as an expired lot is. None is not held.
     */
    heldAt: timestamp({ withTimezone: true }),
    /** Why it is on hold, for the team. */
    holdReason: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('core_stock_lots_org_product_number_key').on(table.orgId, table.productId, table.number),
    index('core_stock_lots_org_expires_idx').on(table.orgId, table.expiresOn),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_stock_lots_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.productId],
      foreignColumns: [products.orgId, products.id],
      name: 'core_stock_lots_product_fkey',
    }).onDelete('cascade'),
  ],
);

/**
 * A plugin's document that moves stock (an order, a receipt, a voucher), with the last version
 * it sent. `stockMoves.replace` takes a version only once and only upward, so a retried or late
 * call never counts twice or undoes a newer one.
 */
export const stockDocuments = pgTable(
  'stock_documents',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    /** The plugin that sent it (`ecommerce`, `accounting`). */
    source: text().notNull(),
    /** The record's kind in the plugin (`order`, `voucher`). */
    docType: text().notNull(),
    docId: text().notNull(),
    // A counter or a clock in microseconds: a safe integer above 2^31.
    version: bigint({ mode: 'number' }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('core_stock_documents_org_doc_key').on(
      table.orgId,
      table.source,
      table.docType,
      table.docId,
    ),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_stock_documents_org_id_fkey',
    }).onDelete('cascade'),
  ],
);

/**
 * What a document moves, by product and place (branch and department, null for none): the
 * lines it was sent with last. `core_product_inventories` holds their sum with every other
 * write, so a move explains a balance ("why are there 7?").
 */
export const stockMoves = pgTable(
  'stock_moves',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    documentId: text().notNull(),
    productId: text().notNull(),
    branchId: text(),
    departmentId: text(),
    /** The shelf in the place; none is the place itself. */
    locationId: text(),
    /** The lot or serial; none for an untracked product, or stock whose lot nobody named. */
    lotId: text(),
    /** In above 0, out below, in the product's unit. */
    count: doublePrecision().default(0).notNull(),
    /** The cost it adds or takes, in the organisation's currency. */
    cost: doublePrecision().default(0).notNull(),
    /** Ordered in or promised out (a reservation), not yet moved. */
    soonIn: doublePrecision().default(0).notNull(),
    soonOut: doublePrecision().default(0).notNull(),
    /** When it moved, as the document says. */
    date: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index('core_stock_moves_org_document_idx').on(table.orgId, table.documentId),
    // A lot's history: every document that moved it.
    index('core_stock_moves_org_lot_idx').on(table.orgId, table.lotId, table.date),
    index('core_stock_moves_org_product_place_idx').on(
      table.orgId,
      table.productId,
      table.branchId,
      table.departmentId,
      table.date,
    ),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_stock_moves_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.documentId],
      foreignColumns: [stockDocuments.id],
      name: 'core_stock_moves_document_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.productId],
      foreignColumns: [products.orgId, products.id],
      name: 'core_stock_moves_product_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.locationId],
      foreignColumns: [stockLocations.id],
      name: 'core_stock_moves_location_fkey',
    }),
    foreignKey({
      columns: [table.lotId],
      foreignColumns: [stockLots.id],
      name: 'core_stock_moves_lot_fkey',
    }).onDelete('cascade'),
  ],
);

/**
 * How many of a product are on each shelf and in each lot of a place: the sum of the moves'
 * counts there. A place's rows add up to its `core_product_inventories` remainder, which keeps
 * the cost and the reservations.
 */
export const stockBalances = pgTable(
  'stock_balances',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    productId: text().notNull(),
    branchId: text(),
    departmentId: text(),
    locationId: text(),
    lotId: text(),
    count: doublePrecision().default(0).notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('core_stock_balances_org_spot_key')
      .on(
        table.orgId,
        table.productId,
        table.branchId,
        table.departmentId,
        table.locationId,
        table.lotId,
      )
      .nullsNotDistinct(),
    index('core_stock_balances_org_lot_idx').on(table.orgId, table.lotId),
    index('core_stock_balances_org_location_idx').on(table.orgId, table.locationId),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_stock_balances_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.productId],
      foreignColumns: [products.orgId, products.id],
      name: 'core_stock_balances_product_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.locationId],
      foreignColumns: [stockLocations.id],
      name: 'core_stock_balances_location_fkey',
    }),
    foreignKey({
      columns: [table.lotId],
      foreignColumns: [stockLots.id],
      name: 'core_stock_balances_lot_fkey',
    }).onDelete('cascade'),
  ],
);
