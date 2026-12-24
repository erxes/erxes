import type { ChatChannel } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { useConfirm } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useChatNav } from './chatState';
import { useChatAction } from './useChat';

const HOUR = 60 * 60_000;

/** How long a conversation can be silenced for. */
export const MUTE_FOR = { hour: HOUR, day: 8 * HOUR, month: 30 * 24 * HOUR };

/** Whether the member hears nothing from the conversation now. */
export const isMuted = ({ membership }: Pick<ChatChannel, 'membership'>) =>
  membership?.notify === 'none' ||
  Boolean(membership?.mutedUntil && Date.parse(membership.mutedUntil) > Date.now());

/** What a member does with a conversation from its row and its details. */
export const useConversation = (channel: ChatChannel) => {
  const { t } = useTranslation('chat');
  const { confirm } = useConfirm();
  const { channelId, home } = useChatNav();
  const { refresh, failed } = useChatAction();
  const { id, membership } = channel;

  // The conversation left the member's list: don't stay on it.
  const gone = () => {
    void refresh();

    if (channelId === id) home();
  };

  const set = useMutation(
    orpc.chat.updateMembership.mutationOptions({ onSuccess: refresh, onError: failed }),
  );

  const hide = useMutation(
    orpc.chat.updateMembership.mutationOptions({ onSuccess: gone, onError: failed }),
  );

  const clear = useMutation(orpc.chat.clear.mutationOptions({ onError: failed }));
  const leave = useMutation(orpc.chat.leave.mutationOptions({ onSuccess: gone, onError: failed }));

  const clearFor = async (away: boolean, message: string) => {
    await confirm({ message });
    clear.mutate({ id, hide: away }, { onSuccess: away ? gone : refresh });
  };

  return {
    pinned: Boolean(membership?.starred),
    muted: isMuted(channel),
    togglePin: () => set.mutate({ id, starred: !membership?.starred }),
    markUnread: () => set.mutate({ id, markedUnread: true }),
    mute: (ms: number) => set.mutate({ id, mutedUntil: new Date(Date.now() + ms).toISOString() }),
    unmute: () =>
      set.mutate({
        id,
        mutedUntil: null,
        ...(membership?.notify === 'none' && { notify: 'all' }),
      }),
    hide: () => hide.mutate({ id, hidden: true }),
    clear: () =>
      clearFor(
        false,
        t('clear-confirm', 'Clear every message here for you? Everyone else keeps them.'),
      ),
    removeForMe: () =>
      clearFor(
        true,
        t(
          'remove-chat-confirm',
          'Delete this chat for you? Its messages go from your list; the other person keeps them.',
        ),
      ),
    leave: async (silent: boolean) => {
      await confirm({
        message: silent
          ? t('leave-silently-confirm', 'Leave without a line in the conversation?')
          : t('leave-confirm', 'Leave this conversation?'),
      });
      leave.mutate({ id, silent });
    },
  };
};
