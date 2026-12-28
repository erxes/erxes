import { MCP_AUTH_KINDS, MCP_SERVER_STATUSES, MCP_TRANSPORTS } from '../enums';
import { sql } from 'drizzle-orm';
import { check, foreignKey, index, jsonb, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { inList, orgIdColumn, pgTable } from '../table';
import { createdAt, updatedAt } from './common';
import { organizations } from './organizations';
import { secrets } from './secrets';
import { users } from './users';

const timestamptz = () => timestamp({ withTimezone: true, mode: 'date' });

export interface McpOAuthMeta {
  issuer: string | null;
  resource: string | null;
  authorizationServer: string;
  tokenAuthMethods: string[];
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint: string | null;
  clientId: string | null;
  scopes: string[];
  dynamicClient: boolean;
}

export interface McpTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  readOnly: boolean;
}

/** An app its member signed in to behind a server, such as Gmail behind One. */
export interface McpApp {
  slug: string;
  name: string;
  iconUrl: string;
}

export const mcpServers = pgTable(
  'mcp_servers',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    name: text().notNull(),
    slug: text().notNull(),
    url: text().notNull(),
    transport: text({ enum: MCP_TRANSPORTS }).notNull(),
    auth: text({ enum: MCP_AUTH_KINDS }).notNull(),
    status: text({ enum: MCP_SERVER_STATUSES }).default('active').notNull(),
    ownerId: text(),
    secretId: text(),
    oauthMeta: jsonb().$type<McpOAuthMeta>(),
    iconUrl: text(),
    tools: jsonb().$type<McpTool[]>().default([]).notNull(),
    instructions: text(),
    apps: jsonb().$type<McpApp[]>().default([]).notNull(),
    toolsSyncedAt: timestamptz(),
    lastError: text(),
    /** Until when one server alone may spend the refresh token: a second use ends the sign-in. */
    refreshLeaseUntil: timestamptz(),
    createdBy: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('core_mcp_servers_org_owner_slug_key').on(
      table.orgId,
      sql`coalesce(${table.ownerId}, '')`,
      table.slug,
    ),
    index('core_mcp_servers_org_owner_idx').on(table.orgId, table.ownerId),
    check('core_mcp_servers_transport_check', inList(table.transport, MCP_TRANSPORTS)),
    check('core_mcp_servers_auth_check', inList(table.auth, MCP_AUTH_KINDS)),
    check('core_mcp_servers_status_check', inList(table.status, MCP_SERVER_STATUSES)),
    check('core_mcp_servers_slug_check', sql`${table.slug} ~ '^[a-z0-9][a-z0-9_]{0,31}$'`),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_mcp_servers_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.ownerId],
      foreignColumns: [users.id],
      name: 'core_mcp_servers_owner_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.secretId],
      foreignColumns: [secrets.id],
      name: 'core_mcp_servers_secret_id_fkey',
    }),
  ],
);
