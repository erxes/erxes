import { agents, apiKeys, type Caller, type Db, roles, users, withOrg } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { can } from '~/http/access';
import { memberOf } from '~/http/auth';
import { actingFor } from '~/modules/apiKeys/actingFor';
import { keyCaller } from '~/modules/apiKeys/keyCaller';

type Member = Extract<Caller, { type: 'user' }>;

export const teamAgentOf = async (client: Db, userId: string) => {
  const [row] = await client
    .select({ agent: agents, key: apiKeys, role: users.role, permissions: roles.permissions })
    .from(agents)
    .innerJoin(apiKeys, eq(apiKeys.id, agents.keyId))
    .innerJoin(users, eq(users.id, agents.userId))
    .innerJoin(roles, and(eq(roles.key, users.role), eq(roles.orgId, users.orgId)))
    .where(and(eq(agents.userId, userId), eq(users.status, 'active'), eq(users.kind, 'agent')))
    .limit(1);

  return row;
};

export const agentCaller = async (
  orgId: string,
  agentId: string,
  memberId: string,
): Promise<Member | null> => {
  const member = await memberOf(orgId, memberId);

  if (!member) return null;

  return withOrg(orgId, async (tx) => {
    const found = await teamAgentOf(tx, agentId);

    if (!found) return null;

    // Apply the team role before resolving actions, connected apps and MCP servers.
    const { role, permissions } = found;

    const key = {
      ...found.key,
      permissions:
        found.key.permissions?.filter((action) => can({ role, permissions }, action)) ?? [],
    };

    const decided = await keyCaller(tx, key, null, { anyAddress: true });

    if (!('caller' in decided)) return null;

    return {
      ...(await actingFor(tx, decided.caller, member)),
      userId: agentId,
      assistant: 'org',
    } satisfies Member;
  });
};
