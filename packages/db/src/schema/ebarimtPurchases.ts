import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  integer,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { EBARIMT_ITC_ENVIRONMENTS, EBARIMT_PURCHASE_FETCH_STATUSES } from '../enums';
import { inList, orgIdColumn, pgTable } from '../table';
import { createdAt, updatedAt } from './common';
import { ebarimtSettings } from './ebarimt';
import { organizations } from './organizations';
import { secrets } from './secrets';

// The purchases eBarimt holds for a config's company: the receipts and invoices other merchants
// issued to it. Staff fetch them for a date range through the tax office's API
// (`getSaleListERP`), signed in as the company's eBarimt user.

const timestamptz = () => timestamp({ withTimezone: true, mode: 'date' });

/**
 * How a config reaches its company's purchases: the tax office's sign-in and API, the eBarimt
 * user, and the company's registration number when the user signs in for several. The password
 * and the API key the tax office issues are in `secretId`. It also keeps the last fetch's state.
 */
export const ebarimtPurchaseLinks = pgTable(
  'ebarimt_purchase_links',
  {
    orgId: orgIdColumn(),
    settingsId: text().notNull(),
    authUrl: text().default(EBARIMT_ITC_ENVIRONMENTS.production.authUrl).notNull(),
    apiUrl: text().default(EBARIMT_ITC_ENVIRONMENTS.production.apiUrl).notNull(),
    username: text().notNull(),
    /** The company's registration number (`pin`); empty: the one the user signs in for. */
    regNo: text().default('').notNull(),
    secretId: text().notNull(),
    /** The last fetch: its days, how far it got, and why it stopped. Null: none yet. */
    fetchStatus: text({ enum: EBARIMT_PURCHASE_FETCH_STATUSES }),
    fetchFrom: date({ mode: 'string' }),
    fetchTo: date({ mode: 'string' }),
    fetchCount: integer().default(0).notNull(),
    fetchError: text(),
    fetchStartedAt: timestamptz(),
    fetchedAt: timestamptz(),
    updatedBy: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({
      columns: [table.orgId, table.settingsId],
      name: 'core_ebarimt_purchase_links_pkey',
    }),
    check(
      'core_ebarimt_purchase_links_fetch_status_check',
      inList(table.fetchStatus, EBARIMT_PURCHASE_FETCH_STATUSES),
    ),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_ebarimt_purchase_links_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.settingsId],
      foreignColumns: [ebarimtSettings.orgId, ebarimtSettings.id],
      name: 'core_ebarimt_purchase_links_settings_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.secretId],
      foreignColumns: [secrets.id],
      name: 'core_ebarimt_purchase_links_secret_id_fkey',
    }),
  ],
);

/**
 * One purchase receipt of a config's company, by its bill (ДДТД): a fetch adds it or brings it up
 * to date. Amounts are in tögrög's smallest unit, as the organisation's receipts.
 */
export const ebarimtPurchases = pgTable(
  'ebarimt_purchases',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    settingsId: text().notNull(),
    /** The bill's ДДТД (`prPosRno`). */
    billId: text().notNull(),
    billDate: timestamptz().notNull(),
    sellerRegNo: text().notNull(),
    sellerName: text().notNull(),
    buyerRegNo: text().notNull(),
    totalAmount: bigint({ mode: 'number' }).notNull(),
    totalVat: bigint({ mode: 'number' }).notNull(),
    totalCityTax: bigint({ mode: 'number' }).notNull(),
    netAmount: bigint({ mode: 'number' }).notNull(),
    /** Where the seller issued it: `POS` (PosAPI) or `INVOICE`. */
    fromType: text().notNull(),
    /** As the tax office names it: `ТӨЛБӨРИЙН БАРИМТ` or `НЭХЭМЖЛЭХ`. */
    receiptType: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('core_ebarimt_purchases_bill_key').on(table.orgId, table.settingsId, table.billId),
    index('core_ebarimt_purchases_date_idx').on(table.orgId, table.settingsId, table.billDate),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_ebarimt_purchases_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.settingsId],
      foreignColumns: [ebarimtSettings.orgId, ebarimtSettings.id],
      name: 'core_ebarimt_purchases_settings_fkey',
    }).onDelete('cascade'),
  ],
);
