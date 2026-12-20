import { orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { liveOptions } from '~/lib/live';

/** What AI employees do for the member. Each change reaches them as a notification too. */
export const useGivenWorks = () =>
  useQuery(
    orpc.assistantWorks.given.queryOptions({
      input: { limit: 30 },
      select: (page) => page.data,
      ...liveOptions(['inbox']),
    }),
  );
