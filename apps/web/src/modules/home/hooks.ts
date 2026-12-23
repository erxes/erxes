import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { orpc } from '@erxes/core-contract/client';
import { forwardPaging, useEveryPage } from '~/lib/cursorList';

// Home reads the same procedures as Contacts and Team members, so their
// invalidations refresh these too.

const STALE_TIME = 30_000;

const RECENT_LIMIT = 8;

export type CountResult = { total: number; capped: boolean };

/** A first page (no cursor) always has its count. */
const count = (page: { totalCount?: number; totalCapped?: boolean }): CountResult => ({
  total: page.totalCount ?? 0,
  capped: page.totalCapped ?? false,
});

export const useContactsOverview = () => {
  const customers = useQuery(
    orpc.customers.list.queryOptions({
      input: { limit: 1, state: 'customer' },
      select: count,
      staleTime: STALE_TIME,
    }),
  );

  const leads = useQuery(
    orpc.customers.list.queryOptions({
      input: { limit: 1, state: 'lead' },
      select: count,
      staleTime: STALE_TIME,
    }),
  );

  const companies = useQuery(
    orpc.companies.list.queryOptions({ input: { limit: 1 }, select: count, staleTime: STALE_TIME }),
  );

  const users = useQuery(
    orpc.users.list.queryOptions({
      input: { limit: 1, status: 'active' },
      select: count,
      staleTime: STALE_TIME,
    }),
  );

  const agents = useQuery(
    orpc.users.list.queryOptions({
      input: { limit: 1, status: 'active', kind: 'agent' },
      select: count,
      staleTime: STALE_TIME,
    }),
  );

  return { customers, leads, companies, users, agents };
};

export const useRecentCustomers = () =>
  useQuery(
    orpc.customers.list.queryOptions({
      input: { limit: RECENT_LIMIT },
      select: (page) => page.data,
      staleTime: STALE_TIME,
    }),
  );

export const useRecentCompanies = () =>
  useQuery(
    orpc.companies.list.queryOptions({
      input: { limit: RECENT_LIMIT },
      select: (page) => page.data,
      staleTime: STALE_TIME,
    }),
  );

/** Every AI employee as a member of the team, for who sees the team but may chat with no agent. */
export const useAiMembers = (enabled: boolean) =>
  useEveryPage(
    useInfiniteQuery(
      orpc.users.list.infiniteOptions({
        ...forwardPaging(100, { keepPages: true }),
        input: (page) => ({ ...page, status: 'active', kind: 'agent' }),
        select: ({ pages }) => pages.flatMap((page) => page.data),
        staleTime: STALE_TIME,
        enabled,
      }),
    ),
  );

export const useHomeTeamMembers = () =>
  useQuery(orpc.users.list.queryOptions({ input: { limit: 20 }, staleTime: STALE_TIME }));
