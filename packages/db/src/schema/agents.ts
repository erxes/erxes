import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import {
  AGENT_TEMPLATES,
  AI_USAGE_SOURCES,
  ASSISTANT_AVATAR_BODIES,
  ASSISTANT_AVATAR_COLORS,
  ASSISTANT_AVATAR_EXPRESSIONS,
} from '../assistantEnums';
import { inList, orgIdColumn, pgTable } from '../table';
import { apiKeys } from './apiKeys';
import { createdAt, updatedAt } from './common';
import { organizations } from './organizations';
import { portals } from './portals';
import { users } from './users';

/**
 * Agents an admin made (Settings › AI agents), such as a shop's sales bot. One runs by the rules
 * of its own API key (`keyId`, a regular key whose secret nobody holds), on the provider and
 * model chosen here or the organisation's default. With a portal (`portalId`) it acts for the
 * customer a conversation is with, through the routes of the plugin whose portal it is.
 */
export const agents = pgTable(
  'agents',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    name: text().notNull(),
    /** The template it started from (`shop`, `hotel`, `tours`, `support`), or null. */
    template: text({ enum: AGENT_TEMPLATES }),
    instructions: text().notNull(),
    provider: text(),
    model: text(),
    keyId: text().notNull(),
    portalId: text(),
    web: boolean().notNull().default(false),
    memory: boolean().notNull().default(true),
    userId: text(),
    /** The most tokens it may use in a UTC month as an AI employee; null: no limit. */
    monthlyTokenLimit: integer(),
    avatarBody: text({ enum: ASSISTANT_AVATAR_BODIES }).default('squircle').notNull(),
    avatarColor: text({ enum: ASSISTANT_AVATAR_COLORS }).default('blue').notNull(),
    avatarExpression: text({ enum: ASSISTANT_AVATAR_EXPRESSIONS }).default('attentive').notNull(),
    createdBy: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index('core_agents_org_idx').on(table.orgId, table.createdAt.desc()),
    uniqueIndex('core_agents_user_id_key').on(table.userId),
    check(
      'core_agents_template_check',
      sql`${table.template} IS NULL OR ${inList(table.template, AGENT_TEMPLATES)}`,
    ),
    check(
      'core_agents_monthly_token_limit_check',
      sql`${table.monthlyTokenLimit} IS NULL OR ${table.monthlyTokenLimit} > 0`,
    ),
    check('core_agents_avatar_body_check', inList(table.avatarBody, ASSISTANT_AVATAR_BODIES)),
    check('core_agents_avatar_color_check', inList(table.avatarColor, ASSISTANT_AVATAR_COLORS)),
    check(
      'core_agents_avatar_expression_check',
      inList(table.avatarExpression, ASSISTANT_AVATAR_EXPRESSIONS),
    ),
    check(
      'core_agents_provider_check',
      sql`${table.provider} IS NULL OR ${table.provider} ~ '^[a-z0-9][a-z0-9-]{0,31}$'`,
    ),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_agents_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.keyId],
      foreignColumns: [apiKeys.id],
      name: 'core_agents_key_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.portalId],
      foreignColumns: [portals.id],
      name: 'core_agents_portal_id_fkey',
    }).onDelete('set null'),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'core_agents_user_id_fkey',
    }).onDelete('set null'),
  ],
);

/**
 * One conversation of an agent, as a plugin keys it (frontline's conversation id): the plugin
 * that talks in it and the customer it is with. Both are fixed by its first message.
 */
export const agentChats = pgTable(
  'agent_chats',
  {
    orgId: orgIdColumn(),
    agentId: text().notNull(),
    key: text().notNull(),
    plugin: text().notNull(),
    customerId: text(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.agentId, table.key], name: 'core_agent_chats_pkey' }),
    foreignKey({
      columns: [table.agentId],
      foreignColumns: [agents.id],
      name: 'core_agent_chats_agent_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_agent_chats_org_id_fkey',
    }).onDelete('cascade'),
  ],
);

export const aiUsage = pgTable(
  'ai_usage',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    source: text({ enum: AI_USAGE_SOURCES }).notNull(),
    agentId: text(),
    plugin: text(),
    agentKey: text(),
    userId: text(),
    conversation: text().notNull(),
    provider: text().notNull(),
    model: text().notNull(),
    responseId: text(),
    inputTokens: integer().notNull(),
    cacheReadTokens: integer().notNull(),
    cacheWriteTokens: integer().notNull(),
    outputTokens: integer().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index('core_ai_usage_org_created_idx').on(table.orgId, table.createdAt),
    index('core_ai_usage_org_agent_created_idx').on(table.orgId, table.agentId, table.createdAt),
    check('core_ai_usage_source_check', inList(table.source, AI_USAGE_SOURCES)),
    check(
      'core_ai_usage_ran_check',
      sql`CASE ${table.source}
        WHEN 'agent' THEN ${table.agentId} IS NOT NULL AND ${table.plugin} IS NULL AND ${table.agentKey} IS NULL
        WHEN 'plugin_agent' THEN ${table.plugin} IS NOT NULL AND ${table.agentKey} IS NOT NULL AND ${table.agentId} IS NULL
        ELSE ${table.userId} IS NOT NULL AND ${table.agentId} IS NULL AND ${table.plugin} IS NULL AND ${table.agentKey} IS NULL
      END`,
    ),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_ai_usage_org_id_fkey',
    }).onDelete('cascade'),
  ],
);
