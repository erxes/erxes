import { foreignKey, primaryKey, text } from 'drizzle-orm/pg-core';
import { EBARIMT_ITC_ENVIRONMENTS } from '../enums';
import { orgIdColumn, pgTable } from '../table';
import { createdAt, updatedAt } from './common';
import { ebarimtSettings } from './ebarimt';
import { organizations } from './organizations';
import { secrets } from './secrets';

/**
 * How a config reaches its company's own data at the tax office's eBarimt API (ITC): the bills
 * other merchants issued to it (purchases) and the ones it issued (sales). It signs in as the
 * company's eBarimt user, with the company's registration number when the user signs in for
 * several. The password and the API key the tax office issues are in `secretId`. Core keeps
 * none of the bills: a plugin asks for a day's and keeps what it needs.
 */
export const ebarimtItcLinks = pgTable(
  'ebarimt_itc_links',
  {
    orgId: orgIdColumn(),
    settingsId: text().notNull(),
    authUrl: text().default(EBARIMT_ITC_ENVIRONMENTS.production.authUrl).notNull(),
    apiUrl: text().default(EBARIMT_ITC_ENVIRONMENTS.production.apiUrl).notNull(),
    username: text().notNull(),
    /** The company's registration number (`pin`); empty: the one the user signs in for. */
    regNo: text().default('').notNull(),
    secretId: text().notNull(),
    updatedBy: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.settingsId], name: 'core_ebarimt_itc_links_pkey' }),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_ebarimt_itc_links_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.settingsId],
      foreignColumns: [ebarimtSettings.orgId, ebarimtSettings.id],
      name: 'core_ebarimt_itc_links_settings_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.secretId],
      foreignColumns: [secrets.id],
      name: 'core_ebarimt_itc_links_secret_id_fkey',
    }),
  ],
);
