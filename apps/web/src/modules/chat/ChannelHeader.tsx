import type { ChatChannel } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import {
  IconInfoCircle,
  IconPin,
  IconPlugConnected,
  IconStar,
  IconStarFilled,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, IconTip, Skeleton } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';
import { ChannelIcon } from './ChannelIntro';
import { PROVIDERS } from './providers';
import { channelTitle, useChatAction } from './useChat';

/** The tabs of a conversation's details panel, as `?details=` names them. */
export const DETAILS_TABS = ['about', 'members', 'pinned', 'apps'] as const;

export type DetailsTab = (typeof DETAILS_TABS)[number];

/** An icon button in the title bar, named by its tooltip. */
const HeaderAction = ({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <IconTip label={label}>
    <Button variant="ghost" size="icon" aria-label={label} aria-pressed={pressed} onClick={onClick}>
      {children}
    </Button>
  </IconTip>
);

const PeopleButton = ({ channel, onOpen }: { channel: ChatChannel; onOpen: () => void }) => {
  const { t } = useTranslation('chat');
  const shown = channel.kind === 'channel' ? [] : channel.people.slice(0, 3);

  return (
    <IconTip label={t('people', 'People')}>
      <button
        type="button"
        onClick={onOpen}
        aria-label={t('member-count', '{{count}} members', { count: channel.memberCount })}
        className="flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs font-medium text-foreground hover:bg-accent"
      >
        {shown.length > 0 && (
          <span className="flex -space-x-1.5">
            {shown.map((person) => (
              <UserAvatar
                key={person.id}
                name={person.name ?? person.email ?? ''}
                src={person.avatarUrl}
                ai={person.kind === 'agent'}
                ring="sm"
                className="size-5"
              />
            ))}
          </span>
        )}
        <span className="tabular-nums">{channel.memberCount}</span>
      </button>
    </IconTip>
  );
};

const StarButton = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const { refresh, failed } = useChatAction();

  const star = useMutation(
    orpc.chat.updateMembership.mutationOptions({ onSuccess: refresh, onError: failed }),
  );

  const starred = Boolean(channel.membership?.starred);

  return (
    <HeaderAction
      label={starred ? t('unstar', 'Remove from Starred') : t('star', 'Star')}
      pressed={starred}
      onClick={() => star.mutate({ id: channel.id, starred: !starred })}
    >
      {starred ? <IconStarFilled className="text-warning" /> : <IconStar />}
    </HeaderAction>
  );
};

/**
 * A conversation's title bar: its name and topic, its people, bridges, pins and details; a skeleton
 * while the conversation loads. Like PageHeader, it leaves room for the sidebar's expand button
 * while the sidebar is collapsed.
 */
export const ChannelHeader = ({
  channel,
  onDetails,
}: {
  channel: ChatChannel | undefined;
  onDetails: (tab: DetailsTab) => void;
}) => (
  <header className="flex h-12 shrink-0 items-center gap-3 border-b bg-background px-4 navigation-collapsed:pl-13">
    {channel ? (
      <HeaderContent channel={channel} onDetails={onDetails} />
    ) : (
      <Skeleton className="h-4 w-40" />
    )}
  </header>
);

const HeaderContent = ({
  channel,
  onDetails,
}: {
  channel: ChatChannel;
  onDetails: (tab: DetailsTab) => void;
}) => {
  const { t } = useTranslation('chat');

  return (
    <>
      <button
        type="button"
        onClick={() => onDetails('about')}
        className="flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-accent"
      >
        {channel.kind === 'channel' && (
          <ChannelIcon channel={channel} className="size-4 shrink-0 text-muted-foreground" />
        )}
        <h1 className="truncate text-sm font-semibold text-foreground">
          {channelTitle(channel) || t('just-you', 'Just you')}
        </h1>
      </button>
      {channel.topic && (
        <p className="hidden min-w-0 flex-1 truncate text-xs text-muted-foreground md:block">
          {channel.topic}
        </p>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {channel.bridges.map((provider) => {
          const { icon: Icon, name } = PROVIDERS[provider];

          return (
            <HeaderAction
              key={provider}
              label={t('bridged-to', 'Bridged to {{app}}', { app: name })}
              onClick={() => onDetails('apps')}
            >
              <Icon />
            </HeaderAction>
          );
        })}
        <PeopleButton channel={channel} onOpen={() => onDetails('members')} />
        <HeaderAction
          label={t('pinned-messages', 'Pinned messages')}
          onClick={() => onDetails('pinned')}
        >
          <IconPin />
        </HeaderAction>
        {channel.membership && <StarButton channel={channel} />}
        {channel.kind === 'channel' && channel.canManage && (
          <HeaderAction label={t('apps', 'Connected apps')} onClick={() => onDetails('apps')}>
            <IconPlugConnected />
          </HeaderAction>
        )}
        <HeaderAction label={t('details', 'Details')} onClick={() => onDetails('about')}>
          <IconInfoCircle />
        </HeaderAction>
      </div>
    </>
  );
};
