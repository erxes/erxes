import {
  bigint,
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
  ],
);
