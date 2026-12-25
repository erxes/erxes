import type { ChatChannel } from '@erxes/core-contract';
import {
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconChevronLeft,
  IconInfoCircle,
  IconPin,
  IconPinFilled,
  IconPlugConnected,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import { Button, IconTip, Skeleton } from 'erxes-ui';
import { useAtom } from 'jotai';
import { type ReactNode, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { lazyNamed } from '~/lib/lazyNamed';
import { ChannelIcon } from './ChannelIcon';
import { chatFullscreenState, type DetailsTab } from './chatState';
import { PersonAvatar } from './PersonAvatar';
import { PROVIDERS } from './providers';
import { channelTitle } from './useChat';
import { usePinChat } from './usePinChat';

const CallButtons = lazyNamed(() => import('./calls/CallButtons'), 'CallButtons');

/** An icon button in the title bar, named by its tooltip. */
export const HeaderAction = ({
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
        className="flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs font-medium text-foreground hover:bg-accent"
      >
        {shown.length > 0 && (
          <span aria-hidden className="flex -space-x-1.5">
            {shown.map((person) => (
              <PersonAvatar
                key={person.id}
                person={person}
                face="xs"
                ring="sm"
                className="size-5"
              />
            ))}
          </span>
        )}
        <span aria-hidden className="tabular-nums">
          {channel.memberCount}
        </span>
        <span className="sr-only">
          {t('member-count', '{{count}} members', { count: channel.memberCount })}
        </span>
      </button>
    </IconTip>
  );
};

/** Keeps the conversation at the top of the member's list. */
const PinButton = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const { pinned, togglePin } = usePinChat(channel);

  return (
    <HeaderAction
      label={pinned ? t('unpin-chat', 'Unpin chat') : t('pin-chat', 'Pin chat')}
      pressed={pinned}
      onClick={togglePin}
    >
      {pinned ? <IconPinFilled className="text-primary-text" /> : <IconPin />}
    </HeaderAction>
  );
};

/** Chat over the whole window, and back beside the page; a phone shows it full screen anyway. */
const FullscreenToggle = () => {
  const { t } = useTranslation('chat');
  const [fullscreen, setFullscreen] = useAtom(chatFullscreenState);

  return (
    <div className="contents max-md:hidden">
      <HeaderAction
        label={
          fullscreen ? t('exit-fullscreen', 'Exit full screen') : t('fullscreen', 'Full screen')
        }
        pressed={fullscreen}
        onClick={() => setFullscreen(!fullscreen)}
      >
        {fullscreen ? <IconArrowsMinimize /> : <IconArrowsMaximize />}
      </HeaderAction>
    </div>
  );
};

/**
 * A conversation's title bar: its name and topic, its people, bridges, pins and details; a skeleton
 * while the conversation loads. While the panel is too narrow for the list beside it, it has the
 * way back to the list and the panel's close button. On a page of its own (`onClose` null) it has
 * nothing to close or to widen.
 */
export const ChannelHeader = ({
  channel,
  onDetails,
  onBack,
  onClose,
}: {
  channel: ChatChannel | undefined;
  onDetails: (tab: DetailsTab) => void;
  onBack: () => void;
  onClose: (() => void) | null;
}) => {
  const { t } = useTranslation('chat');

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-background px-2">
      <div className="contents @2xl/record-panel:hidden">
        <HeaderAction
          label={onClose ? t('all-conversations', 'All conversations') : t('back', 'Back')}
          onClick={onBack}
        >
          <IconChevronLeft />
        </HeaderAction>
      </div>
      {channel ? (
        <HeaderContent channel={channel} onDetails={onDetails} />
      ) : (
        <Skeleton className="mr-auto h-4 w-40" />
      )}
      {onClose && (
        <>
          <FullscreenToggle />
          <div className="contents @2xl/record-panel:hidden">
            <HeaderAction label={t('close', 'Close')} onClick={onClose}>
              <IconX />
            </HeaderAction>
          </div>
        </>
      )}
    </header>
  );
};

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
        <p className="hidden min-w-0 flex-1 truncate text-xs text-muted-foreground @3xl/record-panel:block">
          {channel.topic}
        </p>
      )}
      <ChannelTools channel={channel} onDetails={onDetails} />
    </>
  );
};

/** The conversation controls also fit beside a page's own title. */
export const ChannelTools = ({
  channel,
  onDetails,
}: {
  channel: ChatChannel;
  onDetails: (tab: DetailsTab) => void;
}) => {
  const { t } = useTranslation('chat');

  return (
    <div className="ml-auto flex shrink-0 items-center gap-1">
      <Suspense fallback={null}>
        <CallButtons channel={channel} />
      </Suspense>
      {/* A narrow panel keeps calls, the people and details; the rest are in details too. */}
      <div className="hidden @xl/record-panel:contents">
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
      </div>
      <PeopleButton channel={channel} onOpen={() => onDetails('members')} />
      <div className="hidden @xl/record-panel:contents">
        <HeaderAction
          label={t('search-in-chat', 'Search in this chat')}
          onClick={() => onDetails('search')}
        >
          <IconSearch />
        </HeaderAction>
        {channel.membership && <PinButton channel={channel} />}
      </div>
      {channel.kind === 'channel' && channel.canManage && (
        <div className="hidden @xl/record-panel:contents">
          <HeaderAction label={t('apps', 'Connected apps')} onClick={() => onDetails('apps')}>
            <IconPlugConnected />
          </HeaderAction>
        </div>
      )}
      <HeaderAction label={t('details', 'Details')} onClick={() => onDetails('about')}>
        <IconInfoCircle />
      </HeaderAction>
    </div>
  );
};
