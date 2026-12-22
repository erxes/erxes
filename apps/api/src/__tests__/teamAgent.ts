import type { CoreClient } from './support';

type Access = Parameters<CoreClient['agents']['create']>[0]['access'];

const READS_CONTACTS: Access = { areas: { contacts: 'read' } };

export const teamAgent = async (
  api: CoreClient,
  name: string,
  access: Access = READS_CONTACTS,
  instructions = `You are ${name}.`,
) => {
  const agent = await api.agents.create({ name, instructions, access, inTeam: true });

  if (!agent.userId) throw new Error(`${name} is not in the team`);

  return { id: agent.id, userId: agent.userId };
};

/** Arrange a team role as well as key access for tasks beyond the default Member role. */
export const giveEmployeeRole = async (api: CoreClient, id: string, permissions: string[]) => {
  const role = await api.roles.create({ name: 'Employee duties', permissions });

  return api.users.update({ id, role: role.key });
};
