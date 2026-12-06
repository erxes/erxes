import { sql } from 'drizzle-orm';
import { check, foreignKey, index, text, uniqueIndex } from 'drizzle-orm/pg-core';
import {
  MEMORY_OWNER_KINDS,
  MEMORY_SOURCES,
  SKILL_AUTHORS,
  SKILL_OWNER_KINDS,
} from '../assistantEnums';
import { inList, orgIdColumn, pgTable } from '../table';
import { createdAt, updatedAt } from './common';
import { customers } from './customers';
import { organizations } from './organizations';

export const agentMemories = pgTable(
  'agent_memories',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    ownerKind: text({ enum: MEMORY_OWNER_KINDS }).notNull(),
    ownerId: text().notNull(),
    customerId: text(),
    key: text().notNull(),
    content: text().notNull(),
    source: text({ enum: MEMORY_SOURCES }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('core_agent_memories_general_uniq')
      .on(table.orgId, table.ownerKind, table.ownerId, table.key)
      .where(sql`${table.customerId} IS NULL`),
    uniqueIndex('core_agent_memories_customer_uniq')
      .on(table.orgId, table.ownerKind, table.ownerId, table.customerId, table.key)
      .where(sql`${table.customerId} IS NOT NULL`),
    index('core_agent_memories_owner_idx').on(
      table.orgId,
      table.ownerKind,
      table.ownerId,
      table.customerId,
      table.updatedAt.desc(),
    ),
    check('core_agent_memories_owner_kind_check', inList(table.ownerKind, MEMORY_OWNER_KINDS)),
    check('core_agent_memories_source_check', inList(table.source, MEMORY_SOURCES)),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_agent_memories_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.customerId],
      foreignColumns: [customers.orgId, customers.id],
      name: 'core_agent_memories_customer_id_fkey',
    }).onDelete('cascade'),
  ],
);

export const agentSkills = pgTable(
  'agent_skills',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    ownerKind: text({ enum: SKILL_OWNER_KINDS }).notNull(),
    ownerId: text().notNull(),
    name: text().notNull(),
    description: text().notNull(),
    instructions: text().notNull(),
    author: text({ enum: SKILL_AUTHORS }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('core_agent_skills_uniq').on(
      table.orgId,
      table.ownerKind,
      table.ownerId,
      table.name,
    ),
    check('core_agent_skills_owner_kind_check', inList(table.ownerKind, SKILL_OWNER_KINDS)),
    check('core_agent_skills_author_check', inList(table.author, SKILL_AUTHORS)),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_agent_skills_org_id_fkey',
    }).onDelete('cascade'),
  ],
);
