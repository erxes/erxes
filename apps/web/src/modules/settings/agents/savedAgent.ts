import type { coreContract } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import type { InferContractRouterOutputs } from '@orpc/contract';
import { useQueryClient } from '@tanstack/react-query';

/** An agent as its page reads it: its settings, its key and what it used this month. */
export type SavedAgent = InferContractRouterOutputs<typeof coreContract>['agents']['get'];

/** Reads the agent again everywhere it shows: its page, the rail and the team. */
export const useRefreshAgent = (id: string) => {
  const client = useQueryClient();

  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: orpc.agents.list.key() }),
      client.invalidateQueries({ queryKey: orpc.agents.get.key({ input: { id } }) }),
      client.invalidateQueries({ queryKey: orpc.users.key() }),
    ]);
};
