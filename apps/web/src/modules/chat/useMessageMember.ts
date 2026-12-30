import { orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { useSetAtom } from 'jotai';
import { assistantOpenState } from '~/modules/assistant/assistantState';
import { chatOpenState, useChatNav } from './chatState';
import { useChatAction } from './useChat';

/** Opens the direct chat with a team member beside the page, from wherever their name is. */
export const useMessageMember = () => {
  const { openChannel } = useChatNav();
  const { refresh, failed } = useChatAction();
  const setChatOpen = useSetAtom(chatOpenState);
  const setAssistantOpen = useSetAtom(assistantOpenState);

  return useMutation({
    mutationFn: (memberId: string) => orpc.chat.openDirect.call({ userIds: [memberId] }),
    onSuccess: (channel) => {
      void refresh();
      openChannel(channel.id);
      setAssistantOpen(false);
      setChatOpen(true);
    },
    onError: failed,
  });
};
