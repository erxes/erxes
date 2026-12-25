import type { ChatCall } from '@erxes/core-contract';
import { IconPhone, IconPhoneOff, IconVideo } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotificationPermission } from '~/modules/notifications/useBrowserPermission';
import { useNotificationSettings } from '~/modules/notifications/useNotifications';
import { PersonAvatar } from '../PersonAvatar';
import { loadCalls } from './callSession';
import { useCallName } from './callText';
import { useCallActions } from './currentCall';
import { startRinging } from './ringTone';

/** Shows the call on the desktop while erxes is behind other windows. */
const useDesktopRing = (id: string, title: string, body: string) => {
  const { settings } = useNotificationSettings();
  const permission = useNotificationPermission();
  const enabled = Boolean(settings?.browser) && permission === 'granted';

  useEffect(() => {
    if (!enabled || document.hasFocus()) return;

    const popup = new Notification(title, {
      body,
      tag: `call:${id}`,
      icon: '/favicon.ico',
      requireInteraction: true,
    });

    const clicks = new AbortController();

    popup.addEventListener('click', () => window.focus(), { signal: clicks.signal });

    return () => {
      clicks.abort();
      popup.close();
    };
  }, [enabled, id, title, body]);
};

/** Someone calls the member: who, and answer or decline. */
export const IncomingCall = ({ call }: { call: ChatCall }) => {
  const { t } = useTranslation('chat');
  const { join, decline } = useCallActions();
  const nameOf = useCallName();
  const caller = call.people.find((person) => person.id === call.startedBy);
  const name = nameOf(caller);

  const kind =
    call.kind === 'video' ? t('video-call', 'Video call') : t('voice-call', 'Voice call');

  const about = call.channelName ? `${kind} · ${call.channelName}` : kind;

  useDesktopRing(call.id, name, about);
  useEffect(() => startRinging('incoming'), []);
  // Ready by the time the member answers.
  useEffect(() => void loadCalls().catch(() => undefined), []);

  return (
    <section
      aria-label={t('incoming-call', '{{name}} is calling', { name })}
      className="fixed top-14 right-4 z-50 flex w-80 flex-col gap-4 rounded-xl border bg-background p-4 shadow-xl max-sm:inset-x-4 max-sm:w-auto"
    >
      <div className="flex items-center gap-3">
        {caller && <PersonAvatar person={caller} face="md" className="size-12" />}
        <output className="min-w-0">
          <p className="truncate text-base font-semibold text-foreground">{name}</p>
          <p className="truncate text-sm text-muted-foreground">{about}</p>
        </output>
      </div>
      <div className="flex gap-2">
        <Button
          variant="destructive"
          size="lg"
          className="flex-1"
          disabled={decline.isPending || join.isPending}
          onClick={() => decline.mutate({ id: call.id })}
        >
          <IconPhoneOff />
          {t('decline-call', 'Decline')}
        </Button>
        <Button
          size="lg"
          className="flex-1"
          disabled={join.isPending}
          onClick={() => join.mutate({ id: call.id })}
        >
          {call.kind === 'video' ? <IconVideo /> : <IconPhone />}
          {t('answer-call', 'Answer')}
        </Button>
      </div>
    </section>
  );
};
