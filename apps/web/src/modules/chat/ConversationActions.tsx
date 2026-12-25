import type { ChatChannel } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import {
  IconArchive,
  IconArrowBackUp,
  IconDoorExit,
  IconEraser,
  IconEyeOff,
  IconHome,
  IconTrash,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, useConfirm } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useCan } from '~/modules/auth/session';
import { useChatNav } from './chatState';
import { useChatAction } from './useChat';
import { useConversation } from './useConversation';

const Action = ({
  icon,
  label,
  destructive = false,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  destructive?: boolean;
  onClick: () => void;
}) => (
  <Button
    variant="ghost"
    {...(destructive && { tone: 'destructive' as const })}
    className="justify-start"
    onClick={onClick}
  >
    {icon}
    {label}
  </Button>
);

/** Makes a public channel the one everyone is in: for members who manage chat. */
const MakeDefault = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const can = useCan();
  const { confirm } = useConfirm();
  const { refresh, failed } = useChatAction();

  const update = useMutation(
    orpc.chat.update.mutationOptions({ onSuccess: refresh, onError: failed }),
  );

  const offered =
    channel.kind === 'channel' &&
    channel.visibility === 'public' &&
    !channel.isDefault &&
    !channel.archivedAt &&
    can('chat.manage');

  if (!offered) return null;

  return (
    <Action
      icon={<IconHome />}
      label={t('make-default', 'Make it the default channel')}
      onClick={() =>
        void confirm({
          message: t(
            'make-default-confirm',
            'Make #{{name}} the default channel? Everyone joins it the next time they open chat, and nobody can leave it.',
            { name: channel.name },
          ),
        }).then(() => update.mutate({ id: channel.id, isDefault: true }))
      }
    />
  );
};

/** What changes the conversation for the member alone: hiding, clearing, leaving. */
const MyActions = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const actions = useConversation(channel);

  if (!channel.membership) return null;

  return (
    <>
      <Action icon={<IconEyeOff />} label={t('hide-chat', 'Hide chat')} onClick={actions.hide} />
      <Action
        icon={<IconEraser />}
        label={t('clear-chat', 'Clear messages for me')}
        onClick={() => void actions.clear()}
      />
      {channel.kind === 'direct' && (
        <Action
          icon={<IconTrash />}
          label={t('delete-chat', 'Delete chat')}
          destructive
          onClick={() => void actions.removeForMe()}
        />
      )}
      {channel.kind !== 'direct' && !channel.isDefault && (
        <>
          <Action
            icon={<IconDoorExit />}
            label={t('leave-chat', 'Leave')}
            destructive
            onClick={() => void actions.leave(false)}
          />
          <Action
            icon={<IconDoorExit />}
            label={t('leave-silently', 'Leave silently')}
            destructive
            onClick={() => void actions.leave(true)}
          />
        </>
      )}
    </>
  );
};

/** Archiving and deleting a channel, for those who run it. */
const ChannelActions = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const { home } = useChatNav();
  const { confirm } = useConfirm();
  const { refresh, failed } = useChatAction();

  const archive = useMutation(
    orpc.chat.archive.mutationOptions({ onError: failed, onSuccess: refresh }),
  );

  const remove = useMutation(
    orpc.chat.remove.mutationOptions({
      onError: failed,
      onSuccess: () => {
        void refresh();
        home();
      },
    }),
  );

  if (channel.kind !== 'channel' || !channel.canManage || channel.isDefault) return null;

  return (
    <>
      <Action
        icon={channel.archivedAt ? <IconArrowBackUp /> : <IconArchive />}
        label={
          channel.archivedAt ? t('restore', 'Restore channel') : t('archive', 'Archive channel')
        }
        onClick={() => archive.mutate({ id: channel.id, archived: !channel.archivedAt })}
      />
      <Action
        icon={<IconTrash />}
        label={t('delete-channel', 'Delete channel')}
        destructive
        onClick={() =>
          void confirm({
            message: t('delete-channel-confirm', 'Delete #{{name}} and every message in it?', {
              name: channel.name,
            }),
          }).then(() => remove.mutate({ id: channel.id }))
        }
      />
    </>
  );
};

/** Putting a conversation away, and running a channel, each where it applies. */
export const ConversationActions = ({ channel }: { channel: ChatChannel }) => (
  <div className="flex flex-col gap-1">
    <MakeDefault channel={channel} />
    <MyActions channel={channel} />
    <ChannelActions channel={channel} />
  </div>
);
