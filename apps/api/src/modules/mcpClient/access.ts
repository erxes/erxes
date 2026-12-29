import type { IntegrationScope } from '@erxes/core-contract';
import { caller, mcpServers } from '@erxes/core-db';
import { and, eq, inArray, isNull, or, type SQL, sql } from 'drizzle-orm';
import { can } from '~/http/access';
import { fail } from '~/http/errors';

export const MCP_PERMISSION = 'assistant.manage';

const member = () => caller('user');

const managesOrgConnectors = () => can(member(), MCP_PERMISSION);

/** One owner's connectors: a member's own, or the organisation's for null. */
export const ownedBy = (ownerId: string | null) =>
  ownerId ? eq(mcpServers.ownerId, ownerId) : isNull(mcpServers.ownerId);

export const listedServers = (): SQL | undefined =>
  or(isNull(mcpServers.ownerId), eq(mcpServers.ownerId, member().userId));

export const reachableServers = (): SQL | undefined => {
  const who = member();
  const active = eq(mcpServers.status, 'active');

  if (who.key) {
    return who.key.mcpServers.length
      ? and(active, isNull(mcpServers.ownerId), inArray(mcpServers.id, [...who.key.mcpServers]))
      : sql`false`;
  }

  return and(active, or(isNull(mcpServers.ownerId), eq(mcpServers.ownerId, who.userId)));
};

export const editableSql = () => {
  const { userId } = member();

  return managesOrgConnectors()
    ? sql<boolean>`(${mcpServers.ownerId} is null or ${mcpServers.ownerId} = ${userId})`
    : sql<boolean>`(${mcpServers.ownerId} is not null and ${mcpServers.ownerId} = ${userId})`;
};

export const ownerFor = (scope: IntegrationScope) => {
  const who = member();

  if (who.key) throw fail('NOT_ALLOWED', 'A key cannot add MCP connectors');

  if (scope === 'personal') return who.userId;

  if (!managesOrgConnectors()) {
    throw fail('NOT_ALLOWED', "Your role doesn't allow this", { permission: MCP_PERMISSION });
  }

  return null;
};

export const ensureEditable = (row: { ownerId: string | null }) => {
  const mine = row.ownerId !== null && row.ownerId === member().userId;

  if (mine || (row.ownerId === null && managesOrgConnectors())) return;

  throw fail('NOT_ALLOWED', "Your role doesn't allow this", { permission: MCP_PERMISSION });
};
