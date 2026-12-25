/** Seconds of sound and silence in each ring, and how loud it is. */
const TONES = {
  incoming: { notes: [659, 880], on: 0.9, every: 2.2, volume: 0.18 },
  outgoing: { notes: [440, 480], on: 1, every: 4, volume: 0.05 },
};

const ring = (context: AudioContext, { notes, on, volume }: (typeof TONES)['incoming']) => {
  const start = context.currentTime;
  const gain = context.createGain();

  gain.connect(context.destination);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.05);
  gain.gain.setValueAtTime(volume, start + on - 0.15);
  gain.gain.linearRampToValueAtTime(0, start + on);

  for (const frequency of notes) {
    const note = context.createOscillator();

    note.frequency.value = frequency;
    note.connect(gain);
    note.start(start);
    note.stop(start + on);
  }
};

const play = (kind: keyof typeof TONES, signal: AbortSignal) => {
  const context = new AudioContext();
  const tone = TONES[kind];

  ring(context, tone);

  const timer = setInterval(() => ring(context, tone), tone.every * 1000);

  return new Promise<void>((resolve) => {
    signal.addEventListener(
      'abort',
      () => {
        clearInterval(timer);
        void context.close();
        resolve();
      },
      { once: true },
    );
  });
};

/**
 * Rings until the answer is called: `incoming` for the member called, in one tab only, `outgoing`
 * for the caller. A browser that lets no page sound before a click stays silent.
 */
export const startRinging = (kind: keyof typeof TONES) => {
  const controller = new AbortController();
  const { signal } = controller;

  // Tabs wait for the lock in turn; the ones still waiting when it stops give up.
  navigator.locks
    .request(`erxes:ring:${kind}`, { signal }, () =>
      signal.aborted ? undefined : play(kind, signal),
    )
    .catch(() => undefined);

  return () => controller.abort();
};
