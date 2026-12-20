/** Lets `atOnce` jobs run and `waiting` more wait their turn. The compute runner uses it too. */
export const workerGate = (atOnce: number, waiting: number) => {
  const gate = { running: 0, queue: [] as (() => void)[] };

  const acquire = (signal: AbortSignal) => {
    if (signal.aborted) return Promise.resolve('timed-out' as const);

    if (gate.running < atOnce) {
      gate.running += 1;

      return Promise.resolve('granted' as const);
    }

    if (gate.queue.length >= waiting) return Promise.resolve('full' as const);

    return new Promise<'granted' | 'timed-out'>((resolve) => {
      const grant = () => {
        signal.removeEventListener('abort', cancel);
        resolve('granted');
      };

      const cancel = () => {
        gate.queue.splice(gate.queue.indexOf(grant), 1);
        resolve('timed-out');
      };

      gate.queue.push(grant);
      signal.addEventListener('abort', cancel, { once: true });
    });
  };

  const release = () => {
    const next = gate.queue.shift();

    if (next) next();
    else gate.running -= 1;
  };

  return { acquire, release };
};
