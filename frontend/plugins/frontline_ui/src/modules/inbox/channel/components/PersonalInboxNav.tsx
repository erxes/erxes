import {
  IconComponent,
  NavigationMenuGroup,
  useMultiQueryState,
} from 'erxes-ui';
import { useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { ChannelScope } from '@/channels/types';
import { channelScopeOf } from '@/channels/utils/channelScope';
import { useGetMyChannels } from '@/channels/hooks/useGetMyChannels';
import { ChannelIntegrationItems } from '@/inbox/channel/components/ChannelIntegrationItems';
import { ChannelNavItem } from '@/inbox/channel/components/ChannelNavItem';
import {
  INBOX_TARGET_KEYS,
  InboxTarget,
} from '@/inbox/conversations/constants/inboxTarget';

export const PersonalInboxNav = () => {
  const { t } = useTranslation('frontline', { keyPrefix: 'modules.inbox' });
  const [open, setOpen] = useState(true);
  const { channels } = useGetMyChannels();
  const [{ channelId }, setFilters] =
    useMultiQueryState<InboxTarget>(INBOX_TARGET_KEYS);
  const personalChannel = channels?.find(
    (channel) => channelScopeOf(channel) === ChannelScope.PERSONAL,
  );

  const isActive = !!personalChannel && channelId === personalChannel._id;

  const handleSelectChannel = () => {
    if (!personalChannel) return;

    setFilters({
      channelId: isActive ? null : personalChannel._id,
      integrationId: null,
      integrationType: null,
    });
    if (!isActive) setOpen(true);
  };

  const handleGroupClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as Element;

    if (!target.closest('[data-sidebar="group-label"]')) return;
    if (target.closest('svg')) return;

    const groupLabel = target.closest('[data-sidebar="group-label"]');

    if (groupLabel?.getAttribute('aria-expanded') !== 'false') {
      event.stopPropagation();
    }

    if (!personalChannel) return;

    setFilters({
      channelId: personalChannel._id,
      integrationId: null,
      integrationType: null,
    });
    setOpen(true);
  };

  return (
    <NavigationMenuGroup
      name={t('my-inbox', 'My inbox', { defaultValue: 'My Inbox' })}
      onClickCapture={handleGroupClickCapture}
    >
      <ChannelNavItem
        name={
          personalChannel?.name || t('personal-channel', 'Personal channel')
        }
        icon={
          <IconComponent
            name={personalChannel?.icon ?? undefined}
            className="size-3.5 text-accent-foreground shrink-0"
          />
        }
        isActive={isActive}
        onSelect={handleSelectChannel}
        open={open}
        onOpenChange={setOpen}
        unreadCount={personalChannel?.unreadConversationCount || 0}
      >
        {personalChannel ? (
          <ChannelIntegrationItems
            channelId={personalChannel._id}
            skip={!open}
            emptyMessage={t('no-personal-inbox', 'No personal inbox yet')}
          />
        ) : (
          <div className="text-sm text-accent-foreground ml-8 my-2">
            {t('no-personal-inbox', 'No personal inbox yet')}
          </div>
        )}
      </ChannelNavItem>
    </NavigationMenuGroup>
  );
};
