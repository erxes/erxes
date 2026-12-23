import type { Caller, Db } from '@erxes/core-db';
import { can } from '~/http/access';
import { permissionCatalog } from '~/modules/roles/roles.service';

type Member = Extract<Caller, { type: 'user' }>;

export const actingFor = async (client: Db, actor: Member, member: Member): Promise<Member> => {
  const actions = (await permissionCatalog(client)).map((permission) => permission.action);
  const agentAllows = actions.filter((action) => can(actor, action));
  const memberAllows = actions.filter((action) => can(member, action));

  return {
    ...actor,
    userId: actor.key ? member.userId : actor.userId,
    permissions: agentAllows.filter((action) => memberAllows.includes(action)),
    onBehalfOf: { userId: member.userId, agentAllows, memberAllows },
  };
};
