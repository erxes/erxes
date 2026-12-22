import {
  AGENT_ESCALATION_STATUSES,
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
  integer,
  jsonb,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { inList, orgIdColumn, pgTable } from '../table';
import { createdAt, updatedAt } from './common';
import { organizations } from './organizations';
import { secrets } from './secrets';
import { users } from './users';

type PermissionLacking = (typeof PERMISSION_LACKING)[number];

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

export const assistantThreads = pgTable(
  'assistant_threads',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    userId: text().notNull(),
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
    index('core_assistant_threads_user_updated_idx').on(
      table.orgId,
      table.userId,
      table.updatedAt.desc(),
      table.id.desc(),
    ),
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
    question: jsonb().$type<{ text: string; options: string[]; permission?: string }>(),
    answeredBy: text(),
    result: text(),
    visibleWith: text().array(),
    denied: jsonb().$type<{ permission: string; lacking: PermissionLacking }>(),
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
