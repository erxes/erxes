import { orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { useCan } from '~/modules/auth/session';

/** Every agent made here, for a member who may chat with one. */
export const useAgents = () =>
  useQuery(
    orpc.agents.list.queryOptions({
      enabled: useCan()('assistant.chat'),
      select: (page) => page.data,
    }),
  );

/** The agent behind an AI employee's user, for a member who may change it. */
export const useTeamAgents = () => {
  const manages = useCan()('assistant.manage');
  const agents = useAgents().data;

  return (userId: string) =>
    manages ? agents?.find((agent) => agent.userId === userId) : undefined;
};

export const useTeamAgent = (userId: string) => useTeamAgents()(userId);
