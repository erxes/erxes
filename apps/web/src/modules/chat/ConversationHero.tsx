import type { ChatChannel } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import {
  IconBell,
  IconBellOff,
  IconCamera,
  IconPin,
  IconPinnedOff,
  IconSearch,
  IconUserPlus,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Spinner, useToast } from 'erxes-ui';
import { type ReactNode, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { uploadErrorMessage, uploadFile } from '~/lib/files';
import type { DetailsTab } from './chatState';
import { ConversationAvatar } from './ConversationAvatar';
import { channelTitle, useChatAction } from './useChat';
import { MUTE_FOR, useConversation } from './useConversation';

/** Gives a channel or group its picture. */
const PhotoButton = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const { toast } = useToast();
  const { refresh } = useChatAction();
  const input = useRef<HTMLInputElement>(null);
  const label = t('change-photo', 'Change the picture');

  const save = useMutation({
    mutationFn: async (file: File) => {
      const { id } = await uploadFile(file);

      return orpc.chat.update.call({ id: channel.id, photoFileId: id });
    },
    onSuccess: refresh,
    onError: (error) => toast({ variant: 'destructive', title: uploadErrorMessage(error) }),
  });

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label={label}
        onChange={(event) => {
          const file = event.target.files?.[0];

          if (file) save.mutate(file);

          event.target.value = '';
        }}
      />
      <Button
        variant="outline"
        size="round"
        className="absolute -right-2 -bottom-2"
        aria-label={label}
        disabled={save.isPending}
        onClick={() => input.current?.click()}
      >
        {save.isPending ? <Spinner size="sm" /> : <IconCamera />}
      </Button>
    </>
  );
};

const QuickAction = ({
  icon,
  label,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg px-1 py-2 text-xs text-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&_svg]:size-5 [&_svg]:text-primary-text"
  >
    {icon}
    <span className="text-center text-balance">{label}</span>
  </button>
);

/** The top of a conversation's details: its picture and name, and what is done most often. */
export const ConversationHero = ({
  channel,
  onTab,
}: {
  channel: ChatChannel;
  onTab: (tab: DetailsTab) => void;
}) => {
  const { t } = useTranslation('chat');
  const actions = useConversation(channel);
  const person = channel.kind === 'direct' ? channel.people[0] : undefined;

  return (
    <section className="flex flex-col items-center gap-3 px-4 pt-5">
      <div className="relative">
        <ConversationAvatar channel={channel} />
        {channel.kind !== 'direct' && channel.canManage && !channel.archivedAt && (
          <PhotoButton channel={channel} />
        )}
      </div>
      <div className="flex max-w-full flex-col items-center text-center">
        <h3 className="max-w-full text-base font-semibold break-words text-foreground">
          {channel.kind === 'channel' && '#'}
          {channelTitle(channel) || t('just-you', 'Just you')}
        </h3>
        <p className="max-w-full truncate text-xs text-muted-foreground">
          {person?.email ?? t('member-count', '{{count}} members', { count: channel.memberCount })}
        </p>
      </div>
      <div className="flex w-full gap-1">
        <QuickAction
          icon={<IconSearch />}
          label={t('search', 'Search')}
          onClick={() => onTab('search')}
        />
        {channel.membership && (
          <>
            <QuickAction
              icon={actions.muted ? <IconBellOff /> : <IconBell />}
              label={actions.muted ? t('unmute', 'Unmute') : t('mute-month-short', 'Mute 30 days')}
              onClick={() => (actions.muted ? actions.unmute() : actions.mute(MUTE_FOR.month))}
            />
            <QuickAction
              icon={actions.pinned ? <IconPinnedOff /> : <IconPin />}
              label={actions.pinned ? t('unpin-short', 'Unpin') : t('pin-short', 'Pin')}
              onClick={actions.togglePin}
            />
          </>
        )}
        {channel.kind !== 'direct' && (
          <QuickAction
            icon={<IconUserPlus />}
            label={t('people', 'People')}
            onClick={() => onTab('members')}
          />
        )}
      </div>
    </section>
  );
};
