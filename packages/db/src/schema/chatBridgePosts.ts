import { foreignKey, index, primaryKey, text } from 'drizzle-orm/pg-core';
import { orgIdColumn, pgTable } from '../table';
import { chatBridges, chatMessages } from './chat';
import { createdAt } from './common';
import { organizations } from './organizations';

/**
 * A message erxes posted over a bridge, and its id in the other app (a Discord message, Slack's
 * `ts`, a Telegram message id), so an edit or a delete in erxes reaches the copy there. For a
 * message that came in by the same bridge: the app's thread it was written in, when erxes never
 * got that thread's first message.
 */
export const chatBridgePosts = pgTable(
  'chat_bridge_posts',
  {
    orgId: orgIdColumn(),
    bridgeId: text().notNull(),
    messageId: text().notNull(),
    externalId: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.bridgeId], name: 'core_chat_bridge_posts_pkey' }),
    index('core_chat_bridge_posts_bridge_external_idx').on(table.bridgeId, table.externalId),
    foreignKey({
      columns: [table.bridgeId],
      foreignColumns: [chatBridges.id],
      name: 'core_chat_bridge_posts_bridge_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.messageId],
      foreignColumns: [chatMessages.id],
      name: 'core_chat_bridge_posts_message_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_chat_bridge_posts_org_id_fkey',
    }).onDelete('cascade'),
  ],
);
