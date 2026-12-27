import type { ChatCall } from '@erxes/core-contract';
import { IconArrowsMaximize, IconArrowsMinimize } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '~/modules/auth/session';
import { HeaderAction } from '../ChannelHeader';
import { clock } from '../clock';
import { CallControls } from './CallControls';
import type { CallView } from './callSession';
import { CallPicture, CallSound, CallTile, type Seat } from './CallTile';
import { useCallTitle } from './callText';
import { type CurrentCall, useCallActions } from './currentCall';
import { startRinging } from './ringTone';
import { useCallOver, useCallSeconds } from './useCallLife';

/** How long "Call ended" stays before the window closes. */
const GOODBYE_MS = 1500;

/** The people in the call, then those it still rings; the member first. */
const seatsOf = (call: ChatCall, view: CallView, myId: string): Seat[] => {
  const people = new Map(call.people.map((person) => [person.id, person]));

  const seated = (view.me ? [view.me, ...view.others] : view.others).map((one) => ({
    key: one.userId,
    person: people.get(one.userId),
    me: one === view.me,
    ringing: false,
    muted: !one.audio,
    speaking: view.speaking === one.userId,
    video: one.video,
  }));

  const ringing = call.people
    .filter((person) => person.state === 'ringing' && person.id !== myId)
    .map((person) => ({
      key: person.id,
      person,
      me: false,
      ringing: true,
      muted: false,
      speaking: false,
      video: null,
    }));

  return [...seated, ...ringing];
};

/** What the call is doing now, under its name. */
const useStatus = (call: ChatCall, view: CallView, over: boolean) => {
  const { t } = useTranslation('chat');
  const seconds = useCallSeconds(call);

  if (over) return t('call-over', 'Call ended');

  if (view.status === 'moved') return t('call-moved', 'You took this call on another device');

  if (view.status === 'failed') return t('call-lost', 'The connection was lost');

  if (view.status === 'reconnecting') return t('call-reconnecting', 'Reconnecting…');

  if (view.status === 'connecting') return t('call-connecting', 'Connecting…');

  return seconds === null ? t('calling', 'Calling…') : clock(seconds);
};

/** A browser that keeps the microphone or camera from erxes: what to do about it. */
const Blocked = ({ what }: { what: NonNullable<CallView['blocked']> }) => {
  const { t } = useTranslation('chat');

  return (
    <p
      role="alert"
      className="mx-3 mt-2 rounded-lg bg-warning/10 px-3 py-2 text-xs text-foreground"
    >
      {what === 'audio'
        ? t(
            'microphone-blocked',
            'Nobody hears you: allow the microphone for this site in your browser.',
          )
        : t('camera-blocked', 'Nobody sees you: allow the camera for this site in your browser.')}
    </p>
  );
};

const columns = (count: number) => {
  if (count <= 1) return 'grid-cols-1';

  return count <= 4 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 lg:grid-cols-3';
};

/** Everyone in a grid, beside the shared screen while someone shares one. */
const Stage = ({ seats, view, wide }: { seats: Seat[]; view: CallView; wide: boolean }) => {
  const { t } = useTranslation('chat');
  const sharing = [...view.others, ...(view.me ? [view.me] : [])].find((one) => one.screen);
  const strip = wide && Boolean(sharing);
  // The small window shows the others; the member sees themselves in the large one.
  const shown = wide || seats.length < 2 ? seats : seats.filter((seat) => !seat.me);

  return (
    <div
      className={cn('flex min-h-0 flex-1 gap-2 px-3 pt-2', strip ? 'max-lg:flex-col' : 'flex-col')}
    >
      {sharing?.screen && (
        <div
          className={cn(
            'relative min-h-0 overflow-hidden rounded-lg bg-muted',
            wide ? 'flex-1' : 'aspect-video',
          )}
        >
          <CallPicture whole track={sharing.screen} label={t('shared-screen', 'Shared screen')} />
        </div>
      )}
      <ul
        className={cn(
          'grid min-h-0 gap-2 overflow-y-auto p-0.5',
          strip
            ? 'auto-cols-40 grid-flow-col lg:w-56 lg:grid-flow-row lg:auto-rows-min'
            : [
                wide ? 'flex-1' : 'max-h-80',
                columns(wide ? shown.length : Math.min(2, shown.length)),
              ],
        )}
      >
        {shown.map((seat) => (
          <CallTile key={seat.key} seat={seat} className={cn((!wide || strip) && 'aspect-video')} />
        ))}
      </ul>
    </div>
  );
};

/**
 * The call the member is in, over every page: small in the corner away from the chat panel, or the
 * whole window. It stays while they move around erxes.
 */
export const CallWindow = ({
  current: { call: entered, session },
  live,
}: {
  current: CurrentCall;
  /** The call as the server has it now; none once it ended. */
  live: ChatCall | undefined;
}) => {
  const { t } = useTranslation('chat');
  const { user } = useSession();
  const { hangUp } = useCallActions();
  const view = useSyncExternalStore(session.subscribe, session.getView);
  const [wide, setWide] = useState(entered.kind === 'video');
  const call = live ?? entered;
  const moved = view.status === 'moved';
  const over = useCallOver(call.id, session, { listed: Boolean(live), moved });
  const done = over || moved;
  const title = useCallTitle(call);
  const status = useStatus(call, view, over);
  const ringing = view.status === 'on' && !call.answeredAt && !over;

  useEffect(() => (ringing ? startRinging('outgoing') : undefined), [ringing]);

  const closeWindow = useEffectEvent(() => hangUp({ over: true }));

  useEffect(() => {
    if (!done) return;

    session.close();

    const timer = setTimeout(() => closeWindow(), GOODBYE_MS);

    return () => clearTimeout(timer);
  }, [done, session]);

  const speaker = view.inUse.audiooutput;

  return (
    <section
      aria-label={t('call-with', 'Call with {{name}}', { name: title })}
      className={cn(
        'fixed z-50 flex flex-col bg-background',
        wide
          ? 'inset-0'
          : 'bottom-4 left-4 w-80 rounded-xl border shadow-xl max-sm:inset-x-4 max-sm:top-14 max-sm:bottom-auto max-sm:w-auto',
      )}
    >
      <header className="flex shrink-0 items-center gap-2 px-3 pt-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-foreground">{title}</h2>
          <p className="text-xs text-muted-foreground tabular-nums">{status}</p>
        </div>
        <HeaderAction
          label={wide ? t('call-smaller', 'Shrink the call') : t('call-larger', 'Enlarge the call')}
          onClick={() => setWide(!wide)}
        >
          {wide ? <IconArrowsMinimize /> : <IconArrowsMaximize />}
        </HeaderAction>
      </header>
      {view.blocked && <Blocked what={view.blocked} />}
      <Stage seats={seatsOf(call, view, user.id)} view={view} wide={wide} />
      <CallControls
        session={session}
        view={view}
        camera={call.kind === 'video'}
        onHangUp={() => hangUp({ over: done })}
      />
      {view.others.map(
        (one) => one.audio && <CallSound key={one.userId} track={one.audio} speaker={speaker} />,
      )}
      {view.others.map(
        (one) =>
          one.screenAudio && (
            <CallSound key={`${one.userId}:screen`} track={one.screenAudio} speaker={speaker} />
          ),
      )}
    </section>
  );
};
