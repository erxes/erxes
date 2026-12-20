import { useQueryStates } from 'nuqs';
import { CHAT_LINKS, useFreshBlank } from '~/modules/assistant/page/usePageChat';

/** Opens a blank chat with the AI employee whose page is open. */
export const useNewEmployeeChat = () => {
  const [, setLinks] = useQueryStates(CHAT_LINKS);
  const freshBlank = useFreshBlank();

  return () => {
    freshBlank();
    void setLinks(null, { history: 'push' });
  };
};
