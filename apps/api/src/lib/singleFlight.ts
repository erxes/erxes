/** Callers that ask for the same key while its work runs share that one run. */
export const singleFlight = <T>() => {
  const running = new Map<string, Promise<T>>();

  return (key: string, run: () => Promise<T>) => {
    const current = running.get(key);

    if (current) return current;

    const started = run().finally(() => running.delete(key));

    running.set(key, started);

    return started;
  };
};
