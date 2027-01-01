import {
  AGENT_ESCALATION_STATUSES,
  type ASSISTANT_CHANGE_EFFECTS,
  ASSISTANT_AVATAR_BODIES,
  ASSISTANT_AVATAR_COLORS,
  ASSISTANT_AVATAR_EXPRESSIONS,
  ASSISTANT_RECORD_TYPES,
  ASSISTANT_THREAD_PURPOSES,
  ASSISTANT_WORK_OPEN,
  ASSISTANT_WORK_STATUSES,
} from '../assistantEnums';
import type { PERMISSION_LACKING } from '../enums';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  jsonb,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { inList, orgIdColumn, pgTable } from '../table';
import { chatChannels } from './chat';
import { createdAt, updatedAt } from './common';
import { organizations } from './organizations';
import { users } from './users';

type PermissionLacking = (typeof PERMISSION_LACKING)[number];

export const assistantThreads = pgTable(
  'assistant_threads',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    /** Who started it. */
    userId: text().notNull(),
    /** The AI employee it is with: the whole team shares the chat. Null: the member's own assistant. */
    actsAs: text(),
    plugin: text(),
    agentKey: text(),
    instance: text(),
    title: text(),
    /** Highest completed reply the owner saw in a focused conversation. */
    seenReply: bigint({ mode: 'number' }).default(0).notNull(),
    pinned: boolean().default(false).notNull(),
    /** An AI employee's work or @mention reply: it runs here, and no chat shows it. */
    background: boolean().default(false).notNull(),
    /** The member's direct chat with the AI employee that it answers: private, and it lasts. */
    channelId: text(),
    /** When someone last stopped its reply: what they sent before is not answered any more. */
    stoppedAt: timestamp({ withTimezone: true, mode: 'date' }),
    purpose: text({ enum: ASSISTANT_THREAD_PURPOSES }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check('core_assistant_threads_purpose_check', inList(table.purpose, ASSISTANT_THREAD_PURPOSES)),
    check(
      'core_assistant_threads_agent_check',
      sql`(${table.plugin} IS NULL AND ${table.agentKey} IS NULL AND ${table.instance} IS NULL) OR (${table.plugin} IS NOT NULL AND ${table.agentKey} IS NOT NULL AND ${table.instance} IS NOT NULL)`,
    ),
    foreignKey({
      columns: [table.actsAs],
      foreignColumns: [users.id],
      name: 'core_assistant_threads_acts_as_fkey',
    }),
    uniqueIndex('core_assistant_threads_channel_key')
      .on(table.orgId, table.channelId)
      .where(sql`${table.channelId} IS NOT NULL`),
    foreignKey({
      columns: [table.channelId],
      foreignColumns: [chatChannels.id],
      name: 'core_assistant_threads_channel_id_fkey',
    }).onDelete('cascade'),
    index('core_assistant_threads_user_updated_idx').on(
      table.orgId,
      table.userId,
      table.updatedAt.desc(),
      table.id.desc(),
    ),
    // The team's chats with one AI employee, whoever started them.
    index('core_assistant_threads_acts_as_updated_idx')
      .on(table.orgId, table.actsAs, table.updatedAt.desc(), table.id.desc())
      .where(sql`${table.actsAs} IS NOT NULL AND NOT ${table.background}`),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_assistant_threads_org_id_fkey',
    }).onDelete('cascade'),
  ],
);

export const assistantReferences = pgTable(
  'assistant_references',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    threadId: text().notNull(),
    recordType: text({ enum: ASSISTANT_RECORD_TYPES }).notNull(),
    recordId: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('core_assistant_references_thread_record_key').on(
      table.orgId,
      table.threadId,
      table.recordType,
      table.recordId,
    ),
    check(
      'core_assistant_references_record_type_check',
      inList(table.recordType, ASSISTANT_RECORD_TYPES),
    ),
    foreignKey({
      columns: [table.threadId],
      foreignColumns: [assistantThreads.id],
      name: 'core_assistant_references_thread_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_assistant_references_org_id_fkey',
    }).onDelete('cascade'),
  ],
);

export const assistantSettings = pgTable(
  'assistant_settings',
  {
    orgId: orgIdColumn().primaryKey(),
    codeMode: boolean().default(true).notNull(),
    defaultProvider: text(),
    defaultModel: text(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      'core_assistant_settings_default_provider_check',
      sql`${table.defaultProvider} ~ '^[a-z0-9][a-z0-9-]{0,31}$'`,
    ),
    check(
      'core_assistant_settings_default_model_check',
      sql`(${table.defaultProvider} is null) = (${table.defaultModel} is null)`,
    ),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_assistant_settings_org_id_fkey',
    }).onDelete('cascade'),
  ],
);

export const assistantAppearances = pgTable(
  'assistant_appearances',
  {
    orgId: orgIdColumn(),
    userId: text().notNull(),
    body: text({ enum: ASSISTANT_AVATAR_BODIES }).default('circle').notNull(),
    color: text({ enum: ASSISTANT_AVATAR_COLORS }).default('ink').notNull(),
    expression: text({ enum: ASSISTANT_AVATAR_EXPRESSIONS }).default('neutral').notNull(),
    memory: boolean().default(true).notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ name: 'core_assistant_appearances_pkey', columns: [table.orgId, table.userId] }),
    check('core_assistant_appearances_body_check', inList(table.body, ASSISTANT_AVATAR_BODIES)),
    check('core_assistant_appearances_color_check', inList(table.color, ASSISTANT_AVATAR_COLORS)),
    check(
      'core_assistant_appearances_expression_check',
      inList(table.expression, ASSISTANT_AVATAR_EXPRESSIONS),
    ),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_assistant_appearances_org_id_fkey',
    }).onDelete('cascade'),
  ],
);

export const assistantWorks = pgTable(
  'assistant_works',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    recordType: text().notNull(),
    recordId: text().notNull(),
    link: text(),
    recordName: text(),
    askedBy: text().notNull(),
    agentId: text().notNull(),
    threadId: text().notNull(),
    status: text({ enum: ASSISTANT_WORK_STATUSES }).default('working').notNull(),
    steps: jsonb()
      .$type<{ title: string; done: boolean; skipped?: boolean }[]>()
      .default(sql`'[]'::jsonb`)
      .notNull(),
    question: jsonb().$type<{
      text: string;
      options: string[];
      permission?: string;
      /** It asks to approve this change of `core_assistant_changes`. */
      approval?: {
        changeId: string;
        effect: (typeof ASSISTANT_CHANGE_EFFECTS)[number];
        facts: { label: string; value: string }[];
      };
    }>(),
    answeredBy: text(),
    /** The turn it is on: what an earlier one comes to no longer counts. */
    turnId: text(),
    result: text(),
    visibleWith: text().array(),
    denied: jsonb().$type<{ permission: string; lacking: PermissionLacking }>(),
    /** Who gave it took it out of their inbox: accepted how it ended, or dismissed it. */
    reviewedAt: timestamp({ withTimezone: true, mode: 'date' }),
    /** Out of their inbox for now; cleared when it comes back, or when the work changes. */
    snoozedUntil: timestamp({ withTimezone: true, mode: 'date' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('core_assistant_works_open_key')
      .on(table.orgId, table.recordType, table.recordId)
      .where(inList(table.status, ASSISTANT_WORK_OPEN)),
    index('core_assistant_works_record_idx').on(
      table.orgId,
      table.recordType,
      table.recordId,
      table.createdAt.desc(),
    ),
    index('core_assistant_works_thread_idx').on(table.orgId, table.threadId),
    check('core_assistant_works_status_check', inList(table.status, ASSISTANT_WORK_STATUSES)),
    foreignKey({
      columns: [table.threadId],
      foreignColumns: [assistantThreads.id],
      name: 'core_assistant_works_thread_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.askedBy],
      foreignColumns: [users.id],
      name: 'core_assistant_works_asked_by_fkey',
    }),
    foreignKey({
      columns: [table.agentId],
      foreignColumns: [users.id],
      name: 'core_assistant_works_agent_id_fkey',
    }),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_assistant_works_org_id_fkey',
    }).onDelete('cascade'),
  ],
);

/**
 * An AI employee's work was refused a permission the member who gave it lacks, and they asked
 * who holds it: one holder shares an answer the work goes on with, or declines.
 */
export const agentEscalations = pgTable(
  'agent_escalations',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    workId: text().notNull(),
    agentId: text().notNull(),
    askerId: text().notNull(),
    permission: text().notNull(),
    question: text().notNull(),
    status: text({ enum: AGENT_ESCALATION_STATUSES }).default('open').notNull(),
    decidedBy: text(),
    decidedAt: timestamp({ withTimezone: true, mode: 'date' }),
    sharedText: text(),
    note: text(),
    expiresAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('core_agent_escalations_open_key')
      .on(table.orgId, table.workId, table.permission)
      .where(sql`${table.status} = 'open'`),
    index('core_agent_escalations_work_idx').on(table.orgId, table.workId, table.createdAt.desc()),
    check('core_agent_escalations_status_check', inList(table.status, AGENT_ESCALATION_STATUSES)),
    foreignKey({
      columns: [table.workId],
      foreignColumns: [assistantWorks.id],
      name: 'core_agent_escalations_work_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.agentId],
      foreignColumns: [users.id],
      name: 'core_agent_escalations_agent_id_fkey',
    }),
    foreignKey({
      columns: [table.askerId],
      foreignColumns: [users.id],
      name: 'core_agent_escalations_asker_id_fkey',
    }),
    foreignKey({
      columns: [table.decidedBy],
      foreignColumns: [users.id],
      name: 'core_agent_escalations_decided_by_fkey',
    }),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_agent_escalations_org_id_fkey',
    }).onDelete('cascade'),
  ],
);
