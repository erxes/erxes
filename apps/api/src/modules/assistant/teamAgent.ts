import { agents, apiKeys, type Caller, type Db, users, withOrg } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { can } from '~/http/access';
import { memberOf } from '~/http/auth';
import { keyCaller } from '~/modules/apiKeys/keyCaller';
import { permissionCatalog } from '~/modules/roles/roles.service';

type Member = Extract<Caller, { type: 'user' }>;

export const teamAgentOf = async (client: Db, userId: string) => {
  const [row] = await client
    .select({ agent: agents, key: apiKeys })
    .from(agents)
    .innerJoin(apiKeys, eq(apiKeys.id, agents.keyId))
    .innerJoin(users, eq(users.id, agents.userId))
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
    const decided = found ? await keyCaller(tx, found.key, null, { anyAddress: true }) : null;

    if (!decided || !('caller' in decided)) return null;

    const agent = decided.caller;
    const actions = (await permissionCatalog(tx)).map((permission) => permission.action);
    const memberAllows = actions.filter((action) => can(member, action));

    return {
      ...agent,
      userId: agentId,
      permissions: agent.permissions.filter((action) => memberAllows.includes(action)),
      assistant: 'org',
      onBehalfOf: { userId: member.userId, agentAllows: agent.permissions, memberAllows },
    } satisfies Member;
  });
};
