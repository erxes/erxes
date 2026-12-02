import type { Caller, Db } from '@erxes/core-db';
import { can } from '~/http/access';
import { permissionCatalog } from '~/modules/roles/roles.service';

type Member = Extract<Caller, { type: 'user' }>;

export const actingFor = async (client: Db, key: Member, member: Member): Promise<Member> => {
  const actions = (await permissionCatalog(client)).map((permission) => permission.action);
  const memberAllows = actions.filter((action) => can(member, action));

  return {
    ...key,
    userId: member.userId,
    permissions: key.permissions.filter((action) => memberAllows.includes(action)),
    onBehalfOf: { userId: member.userId, agentAllows: key.permissions, memberAllows },
  };
};
