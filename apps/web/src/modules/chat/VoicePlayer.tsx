import type { ChatMessage } from '@erxes/core-contract';
import { IconPlayerPauseFilled, IconPlayerPlayFilled } from '@tabler/icons-react';
import { Button, useToast } from 'erxes-ui';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** A sound whose waveform isn't known shows bars all alike. */
const PLAIN_WAVE = Array.from({ length: 32 }, () => 20);

/** The waveform's own units: a bar every 4, 28 high. */
const BAR = { step: 4, height: 28, least: 3 };

/** `0:07`, `12:40`. */
export const clock = (seconds: number) => {
  const whole = Math.max(0, Math.round(seconds));

  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

/** The bars as one line drawing, each centred on the middle. */
const barsOf = (levels: number[]) =>
  levels
    .map((level, index) => {
      const half = Math.max(BAR.least, (level / 100) * (BAR.height - 4)) / 2;

      return `M${index * BAR.step + 2} ${BAR.height / 2 - half}v${half * 2}`;
    })
    .join('');

const Waveform = ({ wave, played }: { wave: number[]; played: number }) => (
  <svg
    aria-hidden
    viewBox={`0 0 ${wave.length * BAR.step} ${BAR.height}`}
    preserveAspectRatio="none"
    className="size-full"
    fill="none"
    strokeWidth={2}
    strokeLinecap="round"
  >
    <path d={barsOf(wave)} className="stroke-muted-foreground/40" />
    <path d={barsOf(wave.slice(0, Math.ceil(played * wave.length)))} className="stroke-primary" />
  </svg>
);

/** Plays a voice message: its waveform fills as it plays, and a press on it jumps there. */
export const VoicePlayer = ({ src, voice }: { src: string; voice: ChatMessage['voice'] }) => {
  const { t } = useTranslation('chat');
  const { toast } = useToast();
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const length = voice?.seconds ?? 0;
  const wave = voice?.wave.length ? voice.wave : PLAIN_WAVE;

  useEffect(() => {
    const player = new Audio();
    const listening = new AbortController();
    const { signal } = listening;

    // Fetched on the first press, not for every message on screen.
    player.preload = 'none';
    player.src = src;
    player.addEventListener('play', () => setPlaying(true), { signal });
    player.addEventListener('pause', () => setPlaying(false), { signal });
    player.addEventListener('ended', () => setAt(0), { signal });
    player.addEventListener('timeupdate', () => setAt(player.currentTime), { signal });
    audio.current = player;

    return () => {
      listening.abort();
      player.pause();
    };
  }, [src]);

  const play = () =>
    audio.current?.play().catch((error: unknown) => {
      // Pausing before it starts ends the play with an AbortError.
      if (error instanceof DOMException && error.name === 'AbortError') return;

      toast({
        variant: 'destructive',
        title: t('voice-unplayable', 'This voice message could not be played'),
      });
    });

  const toggle = () => {
    if (playing) audio.current?.pause();
    else void play();
  };

  const seek = (share: number) => {
    if (!audio.current) return;

    audio.current.currentTime = share * length;
    setAt(share * length);
  };

  return (
    <div className="flex w-64 max-w-full items-center gap-2.5 rounded-xl border bg-background px-2.5 py-2">
      <Button
        size="round"
        className="shrink-0"
        aria-label={playing ? t('pause-voice', 'Pause') : t('play-voice', 'Play voice message')}
        onClick={toggle}
      >
        {playing ? <IconPlayerPauseFilled /> : <IconPlayerPlayFilled />}
      </Button>
      <button
        type="button"
        aria-label={t('seek-voice', 'Jump to a place in the voice message')}
        className="h-7 min-w-0 flex-1"
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();

          // A key press has no place on the waveform.
          if (event.clientX) seek((event.clientX - box.left) / box.width);
        }}
      >
        <Waveform wave={wave} played={length ? at / length : 0} />
      </button>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
        {clock(playing || at ? at : length)}
      </span>
    </div>
  );
};
