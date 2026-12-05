import { orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { useCan } from '~/modules/auth/session';

export const useTeamAgents = () => {
  const enabled = useCan()('assistant.manage');
  const agents = useQuery(orpc.agents.list.queryOptions({ enabled }));

  return (userId: string) => agents.data?.data.find((agent) => agent.userId === userId);
};

export const useTeamAgent = (userId: string) => useTeamAgents()(userId);
