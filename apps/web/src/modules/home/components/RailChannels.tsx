import { IconCompass, IconPlus } from '@tabler/icons-react';
import { cn, IconTip, Sidebar } from 'erxes-ui';
import { Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { i18n } from '~/i18n';
import { lazyNamed } from '~/lib/lazyNamed';
import { paths } from '~/lib/paths';
import { ChannelIcon } from '~/modules/chat/ChannelIcon';
import type { RailChannelDialog } from '~/modules/chat/RailChannelDialogs';
import { isUnread, UnreadBadge } from '~/modules/chat/UnreadBadge';
import { useChannels } from '~/modules/chat/useChat';
import { HOME_NS } from '../i18n';

// The dialogs and chat's words load the first time one opens.
const RailChannelDialogs = lazyNamed(async () => {
  const [dialogs] = await Promise.all([
    import('~/modules/chat/RailChannelDialogs'),
    i18n.loadNamespaces('chat'),
  ]);

  return dialogs;
}, 'RailChannelDialogs');

/** The team's channels the member is in, each opening its page. */
export const RailChannels = () => {
  const { t } = useTranslation(HOME_NS);
  const { pathname } = useLocation();
  const channels = useChannels();
  const [dialog, setDialog] = useState<RailChannelDialog | null>(null);
  const create = t('rail.new-channel');

  const rooms = (channels.data?.data ?? [])
    .filter((channel) => channel.kind === 'channel' && !channel.archivedAt)
    .toSorted((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));

  return (
    <Sidebar.Group variant="flush">
      <Sidebar.GroupLabel>{t('rail.channels')}</Sidebar.GroupLabel>
      <IconTip label={create}>
        <Sidebar.GroupAction
          className="top-1.5"
          aria-label={create}
          onClick={() => setDialog('create')}
        >
          <IconPlus />
        </Sidebar.GroupAction>
      </IconTip>
      <Sidebar.GroupContent>
        <Sidebar.Menu>
          {rooms.map((channel) => {
            const to = paths.channel(channel.id);
            const unread = isUnread(channel);

            return (
              <Sidebar.MenuItem key={channel.id}>
                <Sidebar.MenuButton isActive={pathname === to} render={<Link to={to} />}>
                  <ChannelIcon channel={channel} />
                  <span className={cn('truncate', unread && 'pr-5 font-semibold text-foreground')}>
                    {channel.name}
                  </span>
                </Sidebar.MenuButton>
                <UnreadBadge channel={channel} />
              </Sidebar.MenuItem>
            );
          })}
          {channels.isSuccess && rooms.length === 0 && (
            <Sidebar.MenuItem>
              <Sidebar.MenuButton onClick={() => setDialog('browse')}>
                <IconCompass />
                <span className="text-muted-foreground">{t('rail.browse-channels')}</span>
              </Sidebar.MenuButton>
            </Sidebar.MenuItem>
          )}
          {channels.isError && (
            <li role="alert" className="px-2 py-1 text-xs text-destructive-text">
              {t('error')}
            </li>
          )}
        </Sidebar.Menu>
      </Sidebar.GroupContent>
      {dialog && (
        <Suspense fallback={null}>
          <RailChannelDialogs shown={dialog} onShow={setDialog} />
        </Suspense>
      )}
    </Sidebar.Group>
  );
};
