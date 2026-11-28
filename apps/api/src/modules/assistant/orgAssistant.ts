import { type Caller, type Db, newId, roles, users, withOrg } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { can } from '~/http/access';
import { memberOf } from '~/http/auth';
import { fail } from '~/http/errors';
import { permissionCatalog } from '~/modules/roles/roles.service';

type Member = Extract<Caller, { type: 'user' }>;

const ORG_ASSISTANT_NAME = 'Org assistant';

export const insertOrgAssistant = (tx: Db, orgId: string) =>
  tx.insert(users).values({
    id: newId(),
    orgId,
    fullName: ORG_ASSISTANT_NAME,
    firstName: ORG_ASSISTANT_NAME,
    canSignIn: false,
    role: 'member',
    status: 'active',
    kind: 'agent',
  });

export const orgAssistantId = async (client: Db) => {
  const [row] = await client
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.kind, 'agent'), eq(users.status, 'active')))
    .limit(1);

  if (!row) throw fail('NOT_SET_UP', 'The org assistant is turned off in Team');

  return row.id;
};

const agentRow = (tx: Db, agentId: string) =>
  tx
    .select({
      id: users.id,
      role: users.role,
      status: users.status,
      kind: users.kind,
      permissions: roles.permissions,
    })
    .from(users)
    .innerJoin(roles, and(eq(roles.orgId, users.orgId), eq(roles.key, users.role)))
    .where(eq(users.id, agentId))
    .limit(1);

export const orgAssistantCaller = async (
  orgId: string,
  agentId: string,
  memberId: string,
): Promise<Member | null> => {
  const member = await memberOf(orgId, memberId);

  if (!member) return null;

  return withOrg(orgId, async (tx) => {
    const [agent] = await agentRow(tx, agentId);

    if (agent?.status !== 'active' || agent.kind !== 'agent') return null;

    const actions = (await permissionCatalog(tx)).map((permission) => permission.action);
    const agentAllows = actions.filter((action) => can(agent, action));
    const memberAllows = actions.filter((action) => can(member, action));

    return {
      type: 'user',
      userId: agent.id,
      role: agent.role,
      permissions: agentAllows.filter((action) => memberAllows.includes(action)),
      assistant: 'org',
      onBehalfOf: { userId: member.userId, agentAllows, memberAllows },
    } satisfies Member;
  });
};
