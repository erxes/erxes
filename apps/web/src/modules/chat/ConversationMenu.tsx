import type { ChatCategory, ChatChannel } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import {
  IconBell,
  IconBellOff,
  IconCheck,
  IconDoorExit,
  IconDots,
  IconEyeOff,
  IconFolderPlus,
  IconFolderX,
  IconMessageCircleExclamation,
  IconPin,
  IconPinnedOff,
  IconTrash,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { cn, DropdownMenu, Sidebar } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { isUnread } from './UnreadBadge';
import { useChatAction } from './useChat';
import { MUTE_FOR, useConversation } from './useConversation';

type Actions = ReturnType<typeof useConversation>;

/** Silences the conversation for a while, or lets it be heard again. */
const MuteItems = ({ actions }: { actions: Actions }) => {
  const { t } = useTranslation('chat');

  if (actions.muted)
    return (
      <DropdownMenu.Item onClick={actions.unmute}>
        <IconBell />
        {t('unmute', 'Unmute')}
      </DropdownMenu.Item>
    );

  return (
    <DropdownMenu.Sub>
      <DropdownMenu.SubTrigger>
        <IconBellOff />
        {t('mute', 'Mute')}
      </DropdownMenu.SubTrigger>
      <DropdownMenu.SubContent>
        <DropdownMenu.Item onClick={() => actions.mute(MUTE_FOR.hour)}>
          {t('mute-hour', 'For 1 hour')}
        </DropdownMenu.Item>
        <DropdownMenu.Item onClick={() => actions.mute(MUTE_FOR.day)}>
          {t('mute-day', 'For 8 hours')}
        </DropdownMenu.Item>
        <DropdownMenu.Item onClick={() => actions.mute(MUTE_FOR.month)}>
          {t('mute-month', 'For 30 days')}
        </DropdownMenu.Item>
      </DropdownMenu.SubContent>
    </DropdownMenu.Sub>
  );
};

/** Which of the member's categories the conversation is filed under. */
const CategoryItems = ({
  channel,
  categories,
  onNew,
}: {
  channel: ChatChannel;
  categories: ChatCategory[];
  onNew: () => void;
}) => {
  const { t } = useTranslation('chat');
  const { refresh, failed } = useChatAction();
  const current = channel.membership?.categoryId ?? null;

  const file = useMutation(
    orpc.chat.updateMembership.mutationOptions({ onSuccess: refresh, onError: failed }),
  );

  return (
    <>
      <DropdownMenu.Label>{t('move-to', 'Move to category')}</DropdownMenu.Label>
      {categories.map((category) => (
        <DropdownMenu.Item
          key={category.id}
          onClick={() => file.mutate({ id: channel.id, categoryId: category.id })}
        >
          <IconCheck className={cn('size-4', category.id !== current && 'invisible')} />
          {category.name}
        </DropdownMenu.Item>
      ))}
      <DropdownMenu.Item onClick={onNew}>
        <IconFolderPlus />
        {t('new-category-dots', 'New category…')}
      </DropdownMenu.Item>
      {current && (
        <DropdownMenu.Item onClick={() => file.mutate({ id: channel.id, categoryId: null })}>
          <IconFolderX />
          {t('remove-from-category', 'Take out of the category')}
        </DropdownMenu.Item>
      )}
    </>
  );
};

/** Hiding it, and leaving it or, for a direct conversation, deleting it for the member. */
const AwayItems = ({ channel, actions }: { channel: ChatChannel; actions: Actions }) => {
  const { t } = useTranslation('chat');

  return (
    <>
      <DropdownMenu.Item onClick={actions.hide}>
        <IconEyeOff />
        {t('hide-chat', 'Hide chat')}
      </DropdownMenu.Item>
      {channel.kind === 'direct' && (
        <DropdownMenu.Item variant="destructive" onClick={() => void actions.removeForMe()}>
          <IconTrash />
          {t('delete-chat', 'Delete chat')}
        </DropdownMenu.Item>
      )}
      {channel.kind !== 'direct' && !channel.isDefault && (
        <DropdownMenu.Item variant="destructive" onClick={() => void actions.leave(false)}>
          <IconDoorExit />
          {t('leave-chat', 'Leave')}
        </DropdownMenu.Item>
      )}
    </>
  );
};

/** A conversation's menu in the list: pin, unread, mute, its category, and putting it away. */
export const ConversationMenu = ({
  channel,
  categories,
  onNew,
}: {
  channel: ChatChannel;
  categories: ChatCategory[];
  onNew: () => void;
}) => {
  const { t } = useTranslation('chat');
  const actions = useConversation(channel);

  if (!channel.membership) return null;

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={
          <Sidebar.MenuAction
            showOnHover
            aria-label={t('conversation-menu', 'Conversation menu')}
          />
        }
      >
        <IconDots />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" className="min-w-52">
        <DropdownMenu.Item onClick={actions.togglePin}>
          {actions.pinned ? <IconPinnedOff /> : <IconPin />}
          {actions.pinned ? t('unpin-chat', 'Unpin chat') : t('pin-chat', 'Pin chat')}
        </DropdownMenu.Item>
        {!isUnread(channel) && (
          <DropdownMenu.Item onClick={actions.markUnread}>
            <IconMessageCircleExclamation />
            {t('mark-unread', 'Mark as unread')}
          </DropdownMenu.Item>
        )}
        <MuteItems actions={actions} />
        <DropdownMenu.Separator />
        <CategoryItems channel={channel} categories={categories} onNew={onNew} />
        <DropdownMenu.Separator />
        <AwayItems channel={channel} actions={actions} />
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};
