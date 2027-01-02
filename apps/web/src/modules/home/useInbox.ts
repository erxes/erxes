import { useInboxWorks } from '~/modules/assistant/works/useGivenWorks';
import { useNotificationList } from '~/modules/notifications/useNotifications';
import { needsMember } from './needsMember';

/** What waits for the member today: work to decide on, what failed, and work that finished. */
export const useInbox = () => {
  const works = useInboxWorks();
  const news = useNotificationList({ unread: true, important: true });
  const needs = works.data?.filter(needsMember) ?? [];

  return {
    needs,
    failures: news.notifications,
    /** Loads older failures; undefined once all are here. */
    moreFailures: news.hasMore ? news.loadMore : undefined,
    finished: works.data?.filter((work) => !needsMember(work)) ?? [],
    /** How many wait for an answer or a look. */
    waiting: needs.length + news.notifications.length,
    /** What could not be read; the rest shows all the same. */
    error: works.error ?? news.error,
    retry: () => {
      if (works.isError) void works.refetch();

      if (news.error) news.retry();
    },
  };
};
