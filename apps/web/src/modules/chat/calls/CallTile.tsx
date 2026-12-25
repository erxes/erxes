import type { ChatCall } from '@erxes/core-contract';
import { IconMicrophoneOff } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { PersonAvatar } from '../PersonAvatar';
import { useCallName } from './callText';

/** A person of the call as the window draws them, there or still ringing. */
export interface Seat {
  key: string;
  person: ChatCall['people'][number] | undefined;
  me: boolean;
  ringing: boolean;
  muted: boolean;
  speaking: boolean;
  video: MediaStreamTrack | null;
}

/** Plays someone's sound through the speaker the member picked. */
export const CallSound = ({
  track,
  speaker,
}: {
  track: MediaStreamTrack;
  speaker: string | undefined;
}) => {
  useEffect(() => {
    const audio = new Audio();

    audio.srcObject = new MediaStream([track]);

    // Safari has no `setSinkId`; the system's speaker plays there.
    if (speaker && 'setSinkId' in audio) audio.setSinkId(speaker).catch(() => undefined);

    // Refused only on a page the member never clicked, and a call starts with a click.
    audio.play().catch(() => undefined);

    return () => {
      audio.srcObject = null;
    };
  }, [track, speaker]);

  return null;
};

/** A camera or a shared screen. */
export const CallPicture = ({
  track,
  label,
  mirrored = false,
  whole = false,
}: {
  track: MediaStreamTrack;
  label: string;
  /** The member's own camera, as in a mirror. */
  mirrored?: boolean;
  /** Shows all of it, as a shared screen needs, instead of filling the tile. */
  whole?: boolean;
}) => {
  const element = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (element.current) element.current.srcObject = new MediaStream([track]);
  }, [track]);

  return (
    <video
      ref={element}
      autoPlay
      muted
      playsInline
      aria-label={label}
      className={cn(
        'absolute inset-0 size-full',
        whole ? 'object-contain' : 'object-cover',
        mirrored && '-scale-x-100',
      )}
    />
  );
};

/** One person: their camera, or their picture while it is off. */
export const CallTile = ({ seat, className }: { seat: Seat; className?: string }) => {
  const { t } = useTranslation('chat');
  const nameOf = useCallName();
  const name = seat.me ? t('you', 'You') : nameOf(seat.person);

  return (
    <li
      className={cn(
        'relative flex min-h-0 min-w-0 items-center justify-center overflow-hidden rounded-lg bg-muted',
        seat.speaking && 'ring-2 ring-success',
        className,
      )}
    >
      {seat.video ? (
        <CallPicture track={seat.video} label={name} mirrored={seat.me} />
      ) : (
        seat.person && (
          <span className={cn(seat.ringing && 'opacity-50')}>
            <PersonAvatar person={seat.person} face="lg" className="size-16" />
          </span>
        )
      )}
      <span className="absolute bottom-1.5 left-1.5 flex max-w-11/12 items-center gap-1 rounded bg-background/90 px-1.5 py-0.5 text-xs font-medium text-foreground">
        {seat.muted && <IconMicrophoneOff aria-hidden className="size-3.5 shrink-0" />}
        <span className="truncate">
          {seat.ringing ? t('ringing', '{{name}} · ringing…', { name }) : name}
        </span>
        {seat.muted && <span className="sr-only">{t('microphone-off', 'Microphone off')}</span>}
      </span>
    </li>
  );
};
