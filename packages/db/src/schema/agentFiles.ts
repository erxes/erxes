import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { ASSISTANT_SUBAGENT_STATUSES } from '../assistantEnums';
import { inList, orgIdColumn, pgTable } from '../table';
import { assistantThreads } from './assistant';
import { createdAt, updatedAt } from './common';
import { organizations } from './organizations';
import { files } from './platform';
import { users } from './users';

/**
 * Who wrote in a chat the team shares with an AI employee, and how much: a row for each member
 * from their first message on. A member's own chat with the assistant has none.
 */
export const assistantThreadMembers = pgTable(
  'assistant_thread_members',
  {
    orgId: orgIdColumn(),
    threadId: text().notNull(),
    userId: text().notNull(),
    messageCount: integer().default(1).notNull(),
    firstMessageAt: createdAt(),
    lastMessageAt: createdAt(),
  },
  (table) => [
    primaryKey({
      columns: [table.orgId, table.threadId, table.userId],
      name: 'core_assistant_thread_members_pkey',
    }),
    index('core_assistant_thread_members_thread_idx').on(
      table.orgId,
      table.threadId,
      table.lastMessageAt.desc(),
    ),
    foreignKey({
      columns: [table.threadId],
      foreignColumns: [assistantThreads.id],
      name: 'core_assistant_thread_members_thread_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'core_assistant_thread_members_user_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_assistant_thread_members_org_id_fkey',
    }).onDelete('cascade'),
  ],
);

/**
 * A temporary sub-agent: the child conversation a chat's `runSubagent` call works in, for as long
 * as its thread lives. `actsAs` is the AI employee that delegated, null for the assistant.
 */
export const assistantSubagents = pgTable(
  'assistant_subagents',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    userId: text().notNull(),
    actsAs: text(),
    threadId: text().notNull(),
    conversationId: integer().notNull(),
    title: text().notNull(),
    status: text({ enum: ASSISTANT_SUBAGENT_STATUSES }).default('working').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index('core_assistant_subagents_user_idx').on(
      table.orgId,
      table.userId,
      table.status,
      table.updatedAt.desc(),
    ),
    uniqueIndex('core_assistant_subagents_conversation_key').on(
      table.orgId,
      table.threadId,
      table.conversationId,
    ),
    check(
      'core_assistant_subagents_status_check',
      inList(table.status, ASSISTANT_SUBAGENT_STATUSES),
    ),
    foreignKey({
      columns: [table.actsAs],
      foreignColumns: [users.id],
      name: 'core_assistant_subagents_acts_as_fkey',
    }),
    foreignKey({
      columns: [table.threadId],
      foreignColumns: [assistantThreads.id],
      name: 'core_assistant_subagents_thread_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_assistant_subagents_org_id_fkey',
    }).onDelete('cascade'),
  ],
);

/**
 * The files of an AI employee (`agentId`) or of a member's own assistant (`userId`). One with a
 * thread is in that chat's workspace and goes with it; one without was uploaded for every chat.
 */
export const agentFiles = pgTable(
  'agent_files',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    agentId: text(),
    userId: text(),
    threadId: text(),
    path: text().notNull(),
    fileId: text().notNull(),
    contentType: text().notNull(),
    size: integer().notNull(),
    summary: text(),
    /** The title of the temporary sub-agent that wrote it, if one did. */
    writtenBySubagent: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('core_agent_files_agent_path_key')
      .on(table.orgId, table.agentId, table.path)
      .where(sql`${table.threadId} IS NULL AND ${table.agentId} IS NOT NULL`),
    uniqueIndex('core_agent_files_user_path_key')
      .on(table.orgId, table.userId, table.path)
      .where(sql`${table.threadId} IS NULL AND ${table.userId} IS NOT NULL`),
    uniqueIndex('core_agent_files_thread_path_key')
      .on(table.orgId, table.threadId, table.path)
      .where(sql`${table.threadId} IS NOT NULL`),
    index('core_agent_files_agent_idx').on(table.orgId, table.agentId, table.updatedAt.desc()),
    index('core_agent_files_user_idx').on(table.orgId, table.userId, table.updatedAt.desc()),
    // Purging a stored file looks its rows up by it.
    index('core_agent_files_file_idx').on(table.fileId),
    check(
      'core_agent_files_owner_check',
      sql`(${table.agentId} IS NOT NULL AND ${table.userId} IS NULL) OR (${table.agentId} IS NULL AND ${table.userId} IS NOT NULL)`,
    ),
    foreignKey({
      columns: [table.agentId],
      foreignColumns: [users.id],
      name: 'core_agent_files_agent_id_fkey',
    }),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'core_agent_files_user_id_fkey',
    }),
    foreignKey({
      columns: [table.threadId],
      foreignColumns: [assistantThreads.id],
      name: 'core_agent_files_thread_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.fileId],
      foreignColumns: [files.id],
      name: 'core_agent_files_file_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_agent_files_org_id_fkey',
    }).onDelete('cascade'),
  ],
);
