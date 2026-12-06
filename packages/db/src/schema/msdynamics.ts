import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { MSD_ORDER_STATUSES, MSD_SYNC_ACTIONS, MSD_SYNC_KINDS } from '../integrationEnums';
import { inList, orgIdColumn, pgTable } from '../table';
import { createdAt, updatedAt } from './common';
import { integrationConnections } from './integrations';
import { organizations } from './organizations';
import { paymentInvoices } from './payments';

const timestamptz = () => timestamp({ withTimezone: true, mode: 'date' });

/**
 * The sales order a paid invoice became in the organisation's Microsoft
 * Dynamics, one per invoice: `pending` while it is sent (it holds the
 * invoice), then `success` with the order's number, or `failed` with why.
 */
export const msdOrders = pgTable(
  'msd_orders',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    invoiceId: text().notNull(),
    /** The Microsoft Dynamics connection it went through; null once that connection is removed. */
    connectionId: text(),
    status: text({ enum: MSD_ORDER_STATUSES }).default('pending').notNull(),
    /** The sales order's `No` once Microsoft Dynamics made it; kept when a line then failed. */
    orderNo: text(),
    /**
     * When the order was sent, before any answer. Set without an `orderNo`, the
     * order may exist there unknown to erxes: nothing sends it again by itself.
     */
    postedAt: timestamptz(),
    error: text(),
    /** What was sent: the order and its lines. */
    request: jsonb().$type<Record<string, unknown>>(),
    response: jsonb().$type<unknown>(),
    sentAt: timestamptz(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('core_msd_orders_org_id_id_key').on(table.orgId, table.id),
    uniqueIndex('core_msd_orders_invoice_key').on(table.orgId, table.invoiceId),
    index('core_msd_orders_status_idx').on(table.orgId, table.status, table.createdAt),
    check('core_msd_orders_status_check', inList(table.status, MSD_ORDER_STATUSES)),
    check(
      'core_msd_orders_success_check',
      sql`${table.status} <> 'success' or ${table.orderNo} is not null`,
    ),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_msd_orders_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.invoiceId],
      foreignColumns: [paymentInvoices.orgId, paymentInvoices.id],
      name: 'core_msd_orders_invoice_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.connectionId],
      foreignColumns: [integrationConnections.id],
      name: 'core_msd_orders_connection_id_fkey',
    }).onDelete('set null'),
  ],
);

/**
 * A sync run from Microsoft Dynamics' check pages: what it did to which kind,
 * how many rows went through, and the codes that failed with why.
 */
export const msdSyncLogs = pgTable(
  'msd_sync_logs',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    kind: text({ enum: MSD_SYNC_KINDS }).notNull(),
    action: text({ enum: MSD_SYNC_ACTIONS }).notNull(),
    done: integer().notNull(),
    failed: jsonb().$type<{ code: string; error: string }[]>().default([]).notNull(),
    /** Who ran it: a member's id, or an API key's. */
    createdBy: text(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('core_msd_sync_logs_org_id_id_key').on(table.orgId, table.id),
    index('core_msd_sync_logs_created_idx').on(table.orgId, table.createdAt),
    check('core_msd_sync_logs_kind_check', inList(table.kind, MSD_SYNC_KINDS)),
    check('core_msd_sync_logs_action_check', inList(table.action, MSD_SYNC_ACTIONS)),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_msd_sync_logs_org_id_fkey',
    }).onDelete('cascade'),
  ],
);
