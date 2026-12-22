import { foreignKey, primaryKey, text } from 'drizzle-orm/pg-core';
import { orgIdColumn, pgTable } from '../table';
import { chatMessages } from './chat';
import { createdAt } from './common';
import { organizations } from './organizations';
import { users } from './users';

/** Members' emoji reactions on messages: one row per member, message and emoji. */
export const chatReactions = pgTable(
  'chat_reactions',
  {
    orgId: orgIdColumn(),
    messageId: text().notNull(),
    userId: text().notNull(),
    emoji: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({
      columns: [table.messageId, table.emoji, table.userId],
      name: 'core_chat_reactions_pkey',
    }),
    foreignKey({
      columns: [table.messageId],
      foreignColumns: [chatMessages.id],
      name: 'core_chat_reactions_message_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'core_chat_reactions_user_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_chat_reactions_org_id_fkey',
    }).onDelete('cascade'),
  ],
);
