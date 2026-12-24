import { agents, type Caller, type Db, roles, users, withOrg } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { memberOf } from '~/http/auth';
import { actingFor } from '~/modules/apiKeys/actingFor';

type Member = Extract<Caller, { type: 'user' }>;

export const teamAgentOf = async (client: Db, userId: string) => {
  const [row] = await client
    .select({ agent: agents, role: users.role, permissions: roles.permissions })
    .from(agents)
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

    const employee: Member = {
      type: 'user',
      userId: agentId,
      role: found.role,
      permissions: found.permissions,
    };

    return {
      ...(await actingFor(tx, employee, member)),
      assistant: 'org',
    } satisfies Member;
  });
};
