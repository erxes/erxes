import { sql } from 'drizzle-orm';
import { boolean, foreignKey, index, integer, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { orgIdColumn, pgTable } from '../table';
import { createdAt } from './common';
import { organizations } from './organizations';
import { users } from './users';

/**
 * A member's own category in the chat list ("Clients", "Team leads"): their channels and direct
 * conversations filed under it (`chat_members.category_id`), in `position` order. Nobody else
 * sees it.
 */
export const chatCategories = pgTable(
  'chat_categories',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    userId: text().notNull(),
    name: text().notNull(),
    position: integer().default(0).notNull(),
    /** Folded in the list: its conversations hidden under its name. */
    collapsed: boolean().default(false).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index('core_chat_categories_user_idx').on(table.orgId, table.userId, table.position),
    uniqueIndex('core_chat_categories_user_name_key').on(
      table.orgId,
      table.userId,
      sql`lower(${table.name})`,
    ),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'core_chat_categories_user_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_chat_categories_org_id_fkey',
    }).onDelete('cascade'),
  ],
);
