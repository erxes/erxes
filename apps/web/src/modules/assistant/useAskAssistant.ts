import { useSetAtom } from 'jotai';
import { useCan } from '~/modules/auth/session';
import { assistantAskState, assistantOpenState, newChatAction } from './assistantState';
import { useNewPageChat } from './page/usePageChat';
import { useOnAssistantPage } from './useOnAssistantPage';

export const useAskAssistant = () => {
  const allowed = useCan()('assistant.chat');
  const onPage = useOnAssistantPage();
  const setAsk = useSetAtom(assistantAskState);
  const setOpen = useSetAtom(assistantOpenState);
  const newChat = useSetAtom(newChatAction);
  const newPageChat = useNewPageChat();

  const ask = (text: string) => {
    if (onPage) {
      newPageChat();
    } else {
      newChat();
      setOpen(true);
    }

    setAsk({ text });
  };

  return allowed ? ask : null;
};
