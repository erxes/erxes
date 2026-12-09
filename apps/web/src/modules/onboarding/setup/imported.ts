import { useQuery, useQueryClient } from '@tanstack/react-query';
import { orpc } from '@erxes/core-contract/client';

const LIVE_POLL_MS = 4000;

const NEWEST_CUSTOMERS = { limit: 100 } as const;

export const useImported = (live: boolean, since: string | null) => {
  const start = since === null ? null : Date.parse(since);

  const customers = useQuery(
    orpc.customers.list.queryOptions({
      input: NEWEST_CUSTOMERS,
      refetchInterval: live ? LIVE_POLL_MS : false,
    }),
  );

  const count = customers.data
    ? customers.data.data.filter(
        ({ createdAt }) => start !== null && Date.parse(createdAt) >= start,
      ).length
    : null;

  return { count, lookup: customers };
};

export const useRefreshImported = () => {
  const client = useQueryClient();

  return () => client.invalidateQueries({ queryKey: orpc.customers.list.key() });
};
