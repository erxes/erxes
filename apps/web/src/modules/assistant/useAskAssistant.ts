import { useSetAtom } from 'jotai';
import { useCan } from '~/modules/auth/session';
import { assistantAskState, assistantOpenState, newChatAction } from './assistantState';
import { useNewPageChat } from './page/usePageChat';
import { useOnAssistantPage } from './useOnAssistantPage';
import type { ComposerMessage } from './Composer';

export const useAskAssistant = () => {
  const allowed = useCan()('assistant.chat');
  const onPage = useOnAssistantPage();
  const setAsk = useSetAtom(assistantAskState);
  const setOpen = useSetAtom(assistantOpenState);
  const newChat = useSetAtom(newChatAction);
  const newPageChat = useNewPageChat();

  const ask = (text: string | ComposerMessage) => {
    if (onPage) {
      newPageChat();
    } else {
      // A previous first send can still be pending or failed in a tab without a thread.
      newChat(typeof text !== 'string');
      setOpen(true);
    }

    setAsk(text);
  };

  return allowed ? ask : null;
};
