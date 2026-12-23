import type { CoreClient } from './support';

export const teamAgent = async (
  api: CoreClient,
  name: string,
  instructions = `You are ${name}.`,
) => {
  const agent = await api.agents.create({ name, instructions, inTeam: true });

  if (!agent.userId) throw new Error(`${name} is not in the team`);

  return { id: agent.id, userId: agent.userId };
};

/** Arrange a team role for tasks beyond the default Member role. */
export const giveEmployeeRole = async (api: CoreClient, id: string, permissions: string[]) => {
  const role = await api.roles.create({ name: 'Employee duties', permissions });

  return api.users.update({ id, role: role.key });
};
