import type { ChatChannel } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { useChatAction } from './useChat';

/** Whether the conversation is at the top of the member's list, and putting it there or back. */
export const usePinChat = ({ id, membership }: Pick<ChatChannel, 'id' | 'membership'>) => {
  const { refresh, failed } = useChatAction();
  const pinned = Boolean(membership?.starred);

  const pin = useMutation(
    orpc.chat.updateMembership.mutationOptions({ onSuccess: refresh, onError: failed }),
  );

  return { pinned, togglePin: () => pin.mutate({ id, starred: !pinned }) };
};
