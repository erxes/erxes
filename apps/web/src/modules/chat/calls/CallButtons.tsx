import type { ChatChannel } from '@erxes/core-contract';
import { IconPhone, IconVideo } from '@tabler/icons-react';
import { Button, IconTip } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useCallActions, useCurrentCall, useLiveCalls } from './currentCall';

/** Whether the member can call here: people to call, in a conversation still open. */
const callable = (channel: ChatChannel) =>
  channel.kind !== 'channel' &&
  Boolean(channel.membership) &&
  !channel.archivedAt &&
  channel.people.some((person) => person.kind === 'member');

/** Calls the conversation's people, or joins the call going on there. */
export const CallButtons = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const calls = useLiveCalls().data;
  const current = useCurrentCall();
  const { start, join } = useCallActions();
  const live = calls?.data.find((call) => call.channelId === channel.id);
  const pending = start.isPending || join.isPending;

  if (!calls?.enabled || !callable(channel) || current?.call.channelId === channel.id) return null;

  if (live)
    return (
      <Button size="sm" disabled={pending} onClick={() => join.mutate({ id: live.id })}>
        {live.kind === 'video' ? <IconVideo /> : <IconPhone />}
        {t('join-call', 'Join call')}
      </Button>
    );

  const button = (kind: 'voice' | 'video', label: string, icon: React.ReactNode) => (
    <IconTip label={label}>
      <Button
        variant="ghost"
        size="icon"
        aria-label={label}
        disabled={pending}
        onClick={() => start.mutate({ channelId: channel.id, kind })}
      >
        {icon}
      </Button>
    </IconTip>
  );

  return (
    <>
      {button('voice', t('voice-call', 'Voice call'), <IconPhone />)}
      {button('video', t('video-call', 'Video call'), <IconVideo />)}
    </>
  );
};
