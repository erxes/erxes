import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  jsonb,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import { AGENT_APPROVAL_STATUSES } from '../assistantEnums';
import { inList, orgIdColumn, pgTable } from '../table';
import { createdAt, updatedAt } from './common';
import { customers } from './customers';
import { organizations } from './organizations';

/**
 * A call one of a plugin's agents wanted to make that its owner's rules hold back
 * (`asked`): kept with its exact input, made once if a member says yes. A call the agent made
 * itself under a limit is kept too, so the next one counts it.
 */
export const agentApprovals = pgTable(
  'agent_approvals',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    plugin: text().notNull(),
    agentKey: text().notNull(),
    instance: text().notNull(),
    conversation: text().notNull(),
    asked: boolean().notNull(),
    procedure: text().notNull(),
    /** What the route's plugin says it does ("Place an order"), never the model's words. */
    summary: text().notNull(),
    input: jsonb().$type<Record<string, unknown>>().notNull(),
    /** The money in `input`, in its currency's smallest unit; null: the route names none. */
    amount: bigint({ mode: 'number' }),
    currency: text(),
    portalId: text(),
    /** The customer the call acts as; null: a visitor who hasn't signed in. */
    customerId: text(),
    status: text({ enum: AGENT_APPROVAL_STATUSES }).notNull(),
    /** Why it failed or was cancelled. */
    reason: text(),
    /** The member who said yes or no. */
    decidedBy: text(),
    decidedAt: timestamp({ withTimezone: true }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index('core_agent_approvals_conversation_idx').on(
      table.orgId,
      table.plugin,
      table.agentKey,
      table.instance,
      table.conversation,
      table.createdAt,
    ),
    index('core_agent_approvals_customer_idx').on(table.orgId, table.customerId, table.createdAt),
    check('core_agent_approvals_status_check', inList(table.status, AGENT_APPROVAL_STATUSES)),
    check(
      'core_agent_approvals_amount_check',
      sql`(${table.amount} IS NULL) = (${table.currency} IS NULL)`,
    ),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_agent_approvals_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.customerId],
      foreignColumns: [customers.id],
      name: 'core_agent_approvals_customer_id_fkey',
    }).onDelete('cascade'),
  ],
);
