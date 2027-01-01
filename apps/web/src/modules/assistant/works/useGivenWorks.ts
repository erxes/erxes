import type { AssistantWorkGiven } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { type InfiniteData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { type CursorPage, forwardPaging, useEveryPage } from '~/lib/cursorList';
import { liveOptions } from '~/lib/live';

// What AI employees do for the member. Each change reaches them as a notification too.

const rowsOf = ({ pages }: Pick<InfiniteData<CursorPage<AssistantWorkGiven>>, 'pages'>) =>
  pages.flatMap((page) => page.data);

/** Every work that runs, waits for the member or is blocked, however old. */
export const useCurrentWorks = () =>
  useEveryPage(
    useInfiniteQuery(
      orpc.assistantWorks.given.infiniteOptions({
        ...forwardPaging(100, { keepPages: true }),
        input: (page) => ({ ...page, status: 'working,needs_you,blocked' }),
        select: rowsOf,
        ...liveOptions(['inbox']),
      }),
    ),
  );

/** What waits for the member: questions, works that could not finish, and how the others ended. */
export const useInboxWorks = () =>
  useEveryPage(
    useInfiniteQuery(
      orpc.assistantWorks.given.infiniteOptions({
        ...forwardPaging(100, { keepPages: true }),
        input: (page) => ({ ...page, status: 'needs_you,blocked,done,partial', inbox: true }),
        select: rowsOf,
        ...liveOptions(['inbox']),
      }),
    ),
  );

/** The latest works that need nothing from the member. */
export const useLatestWorks = () =>
  useQuery(
    orpc.assistantWorks.given.queryOptions({
      input: { limit: 30, status: 'working,done,partial,stopped' },
      select: (page) => page.data,
      ...liveOptions(['inbox']),
    }),
  );
