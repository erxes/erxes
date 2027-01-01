import { ASSISTANT_CHANGE_EFFECTS, ASSISTANT_CHANGE_STATUSES } from '../assistantEnums';
import { sql } from 'drizzle-orm';
import { check, foreignKey, index, jsonb, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { inList, orgIdColumn, pgTable } from '../table';
import { assistantThreads } from './assistant';
import { createdAt, updatedAt } from './common';
import { organizations } from './organizations';
import { users } from './users';

interface ProcedureCall {
  procedure: string;
  input: Record<string, unknown>;
}

/**
 * The calls that take a change back. `expected` is what the changed fields held right after it: a
 * record someone changed since is left alone.
 */
export interface ChangeUndo {
  calls: ProcedureCall[];
  expected?: ProcedureCall & {
    fields: Record<string, unknown>;
    /** The fields compared by what `fields` holds of them alone, like custom field values. */
    inPart?: string[];
  };
}

/** What the assistant or an AI employee changed in a chat, or waits for the member to approve. */
export const assistantChanges = pgTable(
  'assistant_changes',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    threadId: text().notNull(),
    /** The member it was made for. */
    userId: text().notNull(),
    procedure: text().notNull(),
    input: jsonb().$type<Record<string, unknown>>().notNull(),
    /** What the agent said it does, in the member's words. */
    title: text(),
    /** What the procedure does, in the API's words. */
    summary: text().notNull(),
    /** Why it asked first; null for a change it could make at once. */
    effect: text({ enum: ASSISTANT_CHANGE_EFFECTS }),
    /** What it changes, for the member who decides. */
    facts: jsonb()
      .$type<{ label: string; value: string }[]>()
      .default(sql`'[]'::jsonb`)
      .notNull(),
    status: text({ enum: ASSISTANT_CHANGE_STATUSES }).notNull(),
    undo: jsonb().$type<ChangeUndo>(),
    /** Since when it is being taken back; one erxes went down with can be asked for again. */
    undoingAt: timestamp({ withTimezone: true, mode: 'date' }),
    /** What the call answered, cut short, or why it failed: the agent reads it next. */
    outcome: text(),
    decidedBy: text(),
    decidedAt: timestamp({ withTimezone: true, mode: 'date' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index('core_assistant_changes_thread_idx').on(
      table.orgId,
      table.threadId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index('core_assistant_changes_created_at_idx').on(table.createdAt),
    check('core_assistant_changes_effect_check', inList(table.effect, ASSISTANT_CHANGE_EFFECTS)),
    check('core_assistant_changes_status_check', inList(table.status, ASSISTANT_CHANGE_STATUSES)),
    foreignKey({
      columns: [table.threadId],
      foreignColumns: [assistantThreads.id],
      name: 'core_assistant_changes_thread_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_assistant_changes_org_id_fkey',
    }).onDelete('cascade'),
  ],
);

/** What a member lets the assistant (`agentId` null) or an AI employee do for them without asking. */
export const assistantAllowances = pgTable(
  'assistant_allowances',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    userId: text().notNull(),
    agentId: text(),
    /** The procedure. */
    action: text().notNull(),
    label: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('core_assistant_allowances_action_key').on(
      table.orgId,
      table.userId,
      sql`coalesce(${table.agentId}, '')`,
      table.action,
    ),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'core_assistant_allowances_user_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.agentId],
      foreignColumns: [users.id],
      name: 'core_assistant_allowances_agent_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_assistant_allowances_org_id_fkey',
    }).onDelete('cascade'),
  ],
);
