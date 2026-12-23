import type { coreClient } from './fixtures';

export const hire = async (api: ReturnType<typeof coreClient>, name: string) => {
  const agent = await api.agents.create({
    name,
    instructions: 'Check new leads each morning and flag the ones to call first.',
    inTeam: true,
    avatarBody: 'squircle',
    avatarColor: 'blue',
    avatarExpression: 'attentive',
  });

  if (!agent.userId) throw new Error('Missing employee team member');

  return { id: agent.id, userId: agent.userId };
};

export const pastSession = (api: ReturnType<typeof coreClient>, actsAs: string) =>
  api.assistant.send({
    actsAs,
    provider: 'kimi',
    model: 'kimi-k3',
    message: { parts: [{ type: 'text', text: 'Hello there' }] },
  });
