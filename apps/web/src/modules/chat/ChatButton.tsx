import { IconMessages } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { assistantOpenState } from '~/modules/assistant/assistantState';
import { CoreTabTooltip } from '~/modules/navigation/CoreTabTooltip';
import { chatOpenState, useChatShown } from './chatState';
import { isUnread } from './UnreadBadge';
import { useChannels } from './useChat';
import { isMuted } from './useConversation';

/** Mentions of the member, and whether anything is unread, across their conversations. */
const useUnread = () => {
  const channels = useChannels().data?.data ?? [];

  return {
    mentions: channels.reduce((sum, channel) => sum + channel.mentionCount, 0),
    // Muted conversations stay quiet here; a mention in one still counts.
    unread: channels.some((channel) => isUnread(channel) && !isMuted(channel)),
  };
};

const shown = (count: number) => (count > 99 ? '99+' : String(count));

/** The top bar's way into chat, with its mentions and unread messages, from any page. */
export const ChatButton = () => {
  const { t } = useTranslation('common', { keyPrefix: 'navigation' });
  const setOpen = useSetAtom(chatOpenState);
  const setAssistantOpen = useSetAtom(assistantOpenState);
  const open = useChatShown();
  const { mentions, unread } = useUnread();

  const toggle = () => {
    if (open) {
      setOpen(false);

      return;
    }

    setAssistantOpen(false);
    setOpen(true);
  };

  return (
    <CoreTabTooltip label={t('chat', 'Chat')}>
      <Button
        type="button"
        size="icon"
        variant="nav"
        aria-label={
          mentions
            ? t('chat-mentions', { count: mentions, defaultValue: 'Chat, {{count}} mentions' })
            : t('chat', 'Chat')
        }
        aria-description={!mentions && unread ? t('chat-unread', 'Unread messages') : undefined}
        aria-expanded={open}
        aria-controls="chat-dock"
        className="relative shrink-0"
        onClick={toggle}
      >
        <IconMessages className="size-4" />
        {mentions > 0 && (
          <span className="absolute top-1 right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-destructive-text px-1 text-3xs leading-none font-semibold text-background">
            {shown(mentions)}
          </span>
        )}
        {!mentions && unread && (
          <span className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" />
        )}
      </Button>
    </CoreTabTooltip>
  );
};
