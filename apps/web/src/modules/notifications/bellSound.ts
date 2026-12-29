const NOTES = [
  { frequency: 880, offset: 0, duration: 0.14 },
  { frequency: 1318.5, offset: 0.1, duration: 0.24 },
];

const VOLUME = 0.12;

const chime = async () => {
  if (typeof AudioContext === 'undefined') return;

  const context = new AudioContext();

  try {
    if (context.state === 'suspended') await context.resume();

    if (context.state !== 'running') return;

    const start = context.currentTime;

    for (const { frequency, offset, duration } of NOTES) {
      const gain = context.createGain();
      const note = context.createOscillator();
      const at = start + offset;

      gain.connect(context.destination);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.linearRampToValueAtTime(VOLUME, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);

      note.type = 'sine';
      note.frequency.value = frequency;
      note.connect(gain);
      note.start(at);
      note.stop(at + duration);
    }

    await new Promise<void>((resolve) => {
      setTimeout(resolve, 420);
    });
  } finally {
    await context.close().catch(() => undefined);
  }
};

/**
 * Plays a short bell chime once per arrival across open tabs. Stays silent before a user
 * gesture or in environments without Web Audio.
 */
export const playNotificationBell = (id: string) => {
  if (typeof navigator === 'undefined' || !navigator.locks) {
    void chime().catch(() => undefined);

    return;
  }

  void navigator.locks
    .request(`erxes:bell:${id}`, { ifAvailable: true }, (lock) => (lock ? chime() : undefined))
    .catch(() => undefined);
};
