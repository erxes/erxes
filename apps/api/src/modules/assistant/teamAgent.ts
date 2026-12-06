import { agents, apiKeys, type Caller, type Db, users, withOrg } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { memberOf } from '~/http/auth';
import { actingFor } from '~/modules/apiKeys/actingFor';
import { keyCaller } from '~/modules/apiKeys/keyCaller';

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

    return {
      ...(await actingFor(tx, decided.caller, member)),
      userId: agentId,
      assistant: 'org',
    } satisfies Member;
  });
};
