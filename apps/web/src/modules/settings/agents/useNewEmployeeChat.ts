import { useQueryState } from 'nuqs';
import { useFreshBlank } from '~/modules/assistant/page/usePageChat';

/** Opens a blank chat with the AI employee whose page is open. */
export const useNewEmployeeChat = () => {
  const [, setThreadId] = useQueryState('thread');
  const freshBlank = useFreshBlank();

  return () => {
    freshBlank();
    void setThreadId(null, { history: 'push' });
  };
};
