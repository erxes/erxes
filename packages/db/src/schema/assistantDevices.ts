import { foreignKey, index, integer, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { orgIdColumn, pgTable } from '../table';
import { organizations } from './organizations';
import { secrets } from './secrets';
import { users } from './users';

/** One native Assistant installation. A replacement registration invalidates queued deliveries. */
export const assistantDevices = pgTable(
  'assistant_devices',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    userId: text().notNull(),
    sessionVersion: integer().notNull(),
    sessionId: text().notNull(),
    tokenDigest: text().notNull(),
    tokenSecretId: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex('core_assistant_devices_token_key').on(table.orgId, table.tokenDigest),
    foreignKey({
      columns: [table.tokenSecretId],
      foreignColumns: [secrets.id],
      name: 'core_assistant_devices_token_secret_id_fkey',
    }),
    index('core_assistant_devices_user_idx').on(table.orgId, table.userId),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_assistant_devices_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'core_assistant_devices_user_id_fkey',
    }).onDelete('cascade'),
  ],
);
