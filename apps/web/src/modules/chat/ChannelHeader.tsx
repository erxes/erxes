import type { ChatChannel } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import {
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconChevronLeft,
  IconInfoCircle,
  IconPin,
  IconPlugConnected,
  IconSparkles,
  IconStar,
  IconStarFilled,
  IconX,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, IconTip, Skeleton } from 'erxes-ui';
import { useAtom, useSetAtom } from 'jotai';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChannelIcon } from './ChannelIcon';
import { chatAddingState, chatFullscreenState, type DetailsTab } from './chatState';
import { PersonAvatar } from './PersonAvatar';
import { PROVIDERS } from './providers';
import { channelTitle, mayAddPeople, useChatAction } from './useChat';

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
        aria-label={t('member-count', '{{count}} members', { count: channel.memberCount })}
        className="flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs font-medium text-foreground hover:bg-accent"
      >
        {shown.length > 0 && (
          <span className="flex -space-x-1.5">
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
        <span className="tabular-nums">{channel.memberCount}</span>
      </button>
    </IconTip>
  );
};

const SHOWN_AGENTS = 3;

const AgentsButton = ({ channel, onOpen }: { channel: ChatChannel; onOpen: () => void }) => {
  const { t } = useTranslation('chat');
  const setAdding = useSetAtom(chatAddingState);

  if (channel.kind !== 'channel') return null;

  if (!channel.agents.length)
    return (
      mayAddPeople(channel) && (
        <HeaderAction
          label={t('add-agent', 'Add AI employee')}
          onClick={() => {
            setAdding('agent');
            onOpen();
          }}
        >
          <IconSparkles />
        </HeaderAction>
      )
    );

  const extra = channel.agents.length - SHOWN_AGENTS;
  const names = channel.agents.map((agent) => agent.name ?? agent.email ?? '').join(', ');

  return (
    <IconTip label={names}>
      <button
        type="button"
        onClick={onOpen}
        aria-label={t('agent-count', '{{count}} AI employees', { count: channel.agents.length })}
        className="flex h-7 items-center gap-1 rounded-md px-1 text-xs font-medium text-muted-foreground hover:bg-accent"
      >
        <span className="flex -space-x-1.5">
          {channel.agents.slice(0, SHOWN_AGENTS).map((agent) => (
            <PersonAvatar key={agent.id} person={agent} face="xs" className="size-5" />
          ))}
        </span>
        {extra > 0 && <span className="tabular-nums">+{extra}</span>}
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
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {/* A narrow panel keeps the people, star and details; the rest are tabs in details. */}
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
        <AgentsButton channel={channel} onOpen={() => onDetails('members')} />
        <PeopleButton channel={channel} onOpen={() => onDetails('members')} />
        <div className="hidden @xl/record-panel:contents">
          <HeaderAction
            label={t('pinned-messages', 'Pinned messages')}
            onClick={() => onDetails('pinned')}
          >
            <IconPin />
          </HeaderAction>
        </div>
        {channel.membership && <StarButton channel={channel} />}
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
    </>
  );
};
