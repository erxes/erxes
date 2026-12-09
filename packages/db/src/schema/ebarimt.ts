import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { EBARIMT_PRINT_BLOCKS } from '../enums';
import {
  EBARIMT_BUYER_TYPES,
  EBARIMT_PAPER_SIZES,
  EBARIMT_POINTS_AS,
  EBARIMT_RECEIPT_KINDS,
  EBARIMT_RECEIPT_STATUSES,
  EBARIMT_RULE_KINDS,
  EBARIMT_STATUSES,
  EBARIMT_TAX_TYPES,
  EBARIMT_TAXPAYER_URL,
} from '../enums';
import { inList, orgIdColumn, pgTable } from '../table';
import { createdAt, updatedAt } from './common';
import { organizations } from './organizations';
import { paymentInvoices } from './payments';
import { products } from './products';

// eBarimt, Mongolia's tax receipts. An organisation turns it on in Settings ›
// Integrations; core then sends a receipt to the merchant's PosAPI (a service
// the tax office gives each merchant) for every paid invoice, except a plugin's
// that sends its own, and returns or replaces it when the invoice is refunded.

const timestamptz = () => timestamp({ withTimezone: true, mode: 'date' });

/**
 * One eBarimt config: a merchant's PosAPI and how its receipts are taxed. An organisation may
 * keep several (a branch, another merchant TIN); its default issues an invoice's receipt unless
 * the invoice names another (`ebarimtId`).
 */
export const ebarimtSettings = pgTable(
  'ebarimt_settings',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    /** What staff call it: `Main shop`, `Airport branch`. */
    name: text().notNull(),
    isDefault: boolean().default(false).notNull(),
    status: text({ enum: EBARIMT_STATUSES }).default('active').notNull(),
    /** The merchant's PosAPI 3.0, for example `https://posapi.example.mn`. */
    posApiUrl: text().notNull(),
    /** The tax office's taxpayer lookup a company receipt checks the buyer's number with. */
    taxpayerUrl: text().default(EBARIMT_TAXPAYER_URL).notNull(),
    companyName: text().notNull(),
    merchantTin: text().notNull(),
    posNo: text().default('').notNull(),
    districtCode: text().notNull(),
    branchNo: text().default('').notNull(),
    /**
     * Whether lines carry VAT and city tax, each at its percent. Off: no such tax at all; on at
     * 0 %: the tax, at a 0 % rate.
     */
    hasVat: boolean().default(true).notNull(),
    vatPercent: doublePrecision().default(10).notNull(),
    hasCityTax: boolean().default(false).notNull(),
    cityTaxPercent: doublePrecision().default(0).notNull(),
    /** The product classification code sent on every line. */
    classificationCode: text().default('').notNull(),
    /**
     * Unread: migration 0188 moved these into `core_ebarimt_product_rules`. It stays one release
     * because the API before it still selects it while the new schema applies (expand, then
     * contract, deploy/README.md); the next migration drops it.
     */
    rules: jsonb().$type<unknown[]>().default([]).notNull(),
    /** How what loyalty points paid of an invoice goes on its receipt: a payment or a discount. */
    pointsAs: text({ enum: EBARIMT_POINTS_AS }).default('payment').notNull(),
    updatedBy: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('core_ebarimt_settings_org_id_id_key').on(table.orgId, table.id),
    uniqueIndex('core_ebarimt_settings_default_key')
      .on(table.orgId)
      .where(sql`${table.isDefault}`),
    check('core_ebarimt_settings_status_check', inList(table.status, EBARIMT_STATUSES)),
    check('core_ebarimt_settings_points_as_check', inList(table.pointsAs, EBARIMT_POINTS_AS)),
    check(
      'core_ebarimt_settings_percent_check',
      sql`${table.vatPercent} >= 0 AND ${table.vatPercent} <= 100 AND ${table.cityTaxPercent} >= 0 AND ${table.cityTaxPercent} <= 100`,
    ),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_ebarimt_settings_org_id_fkey',
    }).onDelete('cascade'),
  ],
);

const noIds = sql`'{}'::text[]`;

/**
 * Taxes some products otherwise than their config: a `vat` rule sets their tax type and the tax
 * office's code (VAT-free, 0%, left off), a `ctax` rule their city tax percent. A rule covers the
 * products it lists and those in its categories (and below them), on the receipts of its configs
 * (`settingsIds`; empty: every config). Of each kind, the rule closest to a product wins: one
 * naming it, else one naming the product it is a variant of, else its category's, else the
 * nearest category above. No two rules of a kind name
 * the same product or category for one config (products.service.ts refuses them).
 */
export const ebarimtProductRules = pgTable(
  'ebarimt_product_rules',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    title: text().notNull(),
    kind: text({ enum: EBARIMT_RULE_KINDS }).notNull(),
    productIds: text().array().default(noIds).notNull(),
    categoryIds: text().array().default(noIds).notNull(),
    settingsIds: text().array().default(noIds).notNull(),
    /** `vat`: how the lines are taxed, and the tax office's code for a VAT-free or 0% product. */
    taxType: text({ enum: EBARIMT_TAX_TYPES }),
    taxCode: text(),
    /** `ctax`: the lines' city tax percent, in place of their config's. */
    taxPercent: doublePrecision(),
    updatedBy: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index('core_ebarimt_product_rules_org_idx').on(table.orgId, table.createdAt),
    check('core_ebarimt_product_rules_kind_check', inList(table.kind, EBARIMT_RULE_KINDS)),
    check(
      'core_ebarimt_product_rules_tax_check',
      sql`(${table.kind} = 'vat' and ${table.taxType} is not null and ${table.taxPercent} is null) or (${table.kind} = 'ctax' and ${table.taxType} is null and ${table.taxCode} is null and ${table.taxPercent} is not null and ${table.taxPercent} >= 0 and ${table.taxPercent} <= 100)`,
    ),
    check(
      'core_ebarimt_product_rules_tax_type_check',
      sql`${table.taxType} is null or ${inList(table.taxType, EBARIMT_TAX_TYPES)}`,
    ),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_ebarimt_product_rules_org_id_fkey',
    }).onDelete('cascade'),
  ],
);

/**
 * A main product sold with a sub product (a drink and its deposit bottle) goes on the receipt as
 * one line: as many of the pair as both lines hold, priced together; what is left stays on its own
 * line. A product is the main of one group at most; groups apply in `sortOrder`.
 */
export const ebarimtProductGroups = pgTable(
  'ebarimt_product_groups',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    mainProductId: text().notNull(),
    subProductId: text().notNull(),
    sortOrder: integer().default(0).notNull(),
    isActive: boolean().default(true).notNull(),
    updatedBy: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('core_ebarimt_product_groups_main_key').on(table.orgId, table.mainProductId),
    check(
      'core_ebarimt_product_groups_pair_check',
      sql`${table.mainProductId} <> ${table.subProductId}`,
    ),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_ebarimt_product_groups_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.mainProductId],
      foreignColumns: [products.orgId, products.id],
      name: 'core_ebarimt_product_groups_main_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.subProductId],
      foreignColumns: [products.orgId, products.id],
      name: 'core_ebarimt_product_groups_sub_fkey',
    }).onDelete('cascade'),
  ],
);

/**
 * The organisation's eBarimt receipts: what core sent PosAPI for an invoice, and what a plugin
 * that sends its own (`taxReceipts: 'own'`) sent and recorded here (`source`), with or without an
 * invoice. A `put` issues a receipt, or replaces `previousId`'s after a partial refund or a new
 * buyer; a `return` cancels `previousId`'s. A put that was returned or replaced has `inactiveAt`.
 * Amounts are in the smallest unit, as the invoice's. One pending receipt per invoice at a time:
 * it is the lock while PosAPI is asked. Core never sends a recorded receipt.
 */
export const ebarimtReceipts = pgTable(
  'ebarimt_receipts',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    /** Null only for a receipt a plugin recorded for a sale with no invoice (a POS cash sale). */
    invoiceId: text(),
    /**
     * The plugin that sent it to its own PosAPI and recorded it, with its record and its key for
     * the receipt (one row per key); null: core sent it, for the invoice's record.
     */
    source: text(),
    referenceType: text(),
    referenceId: text(),
    /** The plugin's number for its record (an order's `#0012`): its invoice's, or what it recorded. */
    referenceNumber: text(),
    dedupeKey: text(),
    /**
     * The config that sent it; a return or replacement goes through the same PosAPI. Null for
     * receipts of a setup removed before configs; a config with receipts can't be removed.
     */
    settingsId: text(),
    kind: text({ enum: EBARIMT_RECEIPT_KINDS }).notNull(),
    status: text({ enum: EBARIMT_RECEIPT_STATUSES }).default('pending').notNull(),
    previousId: text(),
    buyerType: text({ enum: EBARIMT_BUYER_TYPES }).notNull(),
    customerTin: text(),
    customerName: text(),
    consumerNo: text(),
    totalAmount: bigint({ mode: 'number' }).default(0).notNull(),
    totalVat: bigint({ mode: 'number' }).default(0).notNull(),
    totalCityTax: bigint({ mode: 'number' }).default(0).notNull(),
    /** PosAPI's answer: the bill's id and date, the lottery number and the QR text. */
    billId: text(),
    billDate: text(),
    /** Kept only to print the receipt again: never listed, filtered or searched. */
    lottery: text(),
    qrData: text(),
    error: text(),
    request: jsonb().$type<Record<string, unknown>>(),
    response: jsonb().$type<unknown>(),
    inactiveAt: timestamptz(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('core_ebarimt_receipts_org_id_id_key').on(table.orgId, table.id),
    index('core_ebarimt_receipts_invoice_idx').on(table.orgId, table.invoiceId, table.createdAt),
    index('core_ebarimt_receipts_created_idx').on(table.orgId, table.createdAt),
    // The activity's searches: by config, by bill (ДДТД), by buyer, by the plugin's number.
    index('core_ebarimt_receipts_settings_idx').on(table.orgId, table.settingsId, table.createdAt),
    index('core_ebarimt_receipts_bill_idx').on(table.orgId, table.billId),
    index('core_ebarimt_receipts_customer_idx').on(table.orgId, table.customerTin),
    index('core_ebarimt_receipts_number_idx').on(table.orgId, table.referenceNumber),
    // One send in flight per invoice; a put PosAPI may have issued (unconfirmed, still in force)
    // holds the invoice the same way until staff set it aside.
    uniqueIndex('core_ebarimt_receipts_pending_key')
      .on(table.orgId, table.invoiceId)
      .where(
        sql`${table.status} = 'pending' or (${table.kind} = 'put' and ${table.status} = 'unconfirmed' and ${table.inactiveAt} is null)`,
      ),
    uniqueIndex('core_ebarimt_receipts_dedupe_key')
      .on(table.orgId, table.source, table.dedupeKey)
      .where(sql`${table.source} is not null`),
    index('core_ebarimt_receipts_reference_idx')
      .on(table.orgId, table.source, table.referenceId)
      .where(sql`${table.source} is not null`),
    // Core's receipts belong to an invoice; a recorded one names its plugin, record and key.
    check(
      'core_ebarimt_receipts_recorded_check',
      sql`(${table.source} is null and ${table.invoiceId} is not null and ${table.referenceType} is null and ${table.referenceId} is null and ${table.dedupeKey} is null) or (${table.source} is not null and ${table.referenceType} is not null and ${table.referenceId} is not null and ${table.dedupeKey} is not null)`,
    ),
    check('core_ebarimt_receipts_kind_check', inList(table.kind, EBARIMT_RECEIPT_KINDS)),
    check('core_ebarimt_receipts_status_check', inList(table.status, EBARIMT_RECEIPT_STATUSES)),
    check('core_ebarimt_receipts_buyer_type_check', inList(table.buyerType, EBARIMT_BUYER_TYPES)),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_ebarimt_receipts_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.invoiceId],
      foreignColumns: [paymentInvoices.orgId, paymentInvoices.id],
      name: 'core_ebarimt_receipts_invoice_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.previousId],
      foreignColumns: [table.orgId, table.id],
      name: 'core_ebarimt_receipts_previous_fkey',
    }),
  ],
);

/** One part of a printed receipt, in its place; `visible: false` leaves it off. */
export interface EbarimtPrintBlock {
  type: (typeof EBARIMT_PRINT_BLOCKS)[number];
  visible: boolean;
}

/**
 * How a plugin's receipts print: the paper, the parts in order and the
 * header and footer text. None: core's default for that plugin.
 */
export const ebarimtPrintTemplates = pgTable(
  'ebarimt_print_templates',
  {
    orgId: orgIdColumn(),
    /** A plugin eBarimt issues receipts for (`core` for core's own). */
    plugin: text().notNull(),
    paperSize: text({ enum: EBARIMT_PAPER_SIZES }).default('80mm').notNull(),
    blocks: jsonb().$type<EbarimtPrintBlock[]>().default([]).notNull(),
    headerText: text().default('').notNull(),
    footerText: text().default('').notNull(),
    updatedBy: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({
      columns: [table.orgId, table.plugin],
      name: 'core_ebarimt_print_templates_pkey',
    }),
    check(
      'core_ebarimt_print_templates_paper_size_check',
      inList(table.paperSize, EBARIMT_PAPER_SIZES),
    ),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_ebarimt_print_templates_org_id_fkey',
    }).onDelete('cascade'),
  ],
);
