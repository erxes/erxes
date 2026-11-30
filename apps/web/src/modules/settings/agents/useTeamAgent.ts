import { orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { useCan } from '~/modules/auth/session';

export const useTeamAgent = (userId: string) => {
  const enabled = useCan()('assistant.manage');
  const agents = useQuery(orpc.agents.list.queryOptions({ enabled }));

  return agents.data?.data.find((agent) => agent.userId === userId);
};
