import { useInboxWorks } from '~/modules/assistant/works/useGivenWorks';
import { useNotificationList } from '~/modules/notifications/useNotifications';
import { needsMember } from './needsMember';

/** What waits for the member today: work to decide on, what failed, and work that finished. */
export const useInbox = () => {
  const works = useInboxWorks().data ?? [];
  const { notifications } = useNotificationList({ unread: true, important: true });

  return {
    needs: works.filter(needsMember),
    failures: notifications,
    finished: works.filter((work) => !needsMember(work)),
  };
};
