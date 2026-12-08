import type { Appearance } from '@erxes/core-contract/authAppearance';
import { MutationObserver, QueryClient, QueryObserver, queryOptions } from '@tanstack/react-query';
import { describe, expect, it } from 'vite-plus/test';
import { appearanceSaves } from '../appearanceSaves';

type Session = { appearance: Appearance };

const DEFAULTS: Appearance = {
  layout: 'default',
  navPosition: 'start',
  frameColor: 'indigo',
  animate: true,
};

const { queryKey: sessionKey } = queryOptions<Session>({ queryKey: ['auth', 'me'] });

/** A promise the test settles by hand. */
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;

  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });

  return { promise, resolve, reject };
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** An account on a server whose session reads and saves answer only when the test says so. */
const account = () => {
  let stored = DEFAULTS;
  const reads: ReturnType<typeof deferred<Session>>[] = [];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  client.setQueryDefaults(sessionKey, {
    queryFn: () => {
      const read = deferred<Session>();

      reads.push(read);

      return read.promise;
    },
  });
  client.setQueryData(sessionKey, { appearance: stored });
  // The app reads the session on every page, so the query has an observer.
  new QueryObserver(client, { queryKey: sessionKey, staleTime: Infinity }).subscribe(() => {});

  /** Answers the read with the account as it is now. */
  const answerRead = (index: number) => reads[index]?.resolve({ appearance: stored });

  const save = (change: Partial<Appearance>) => {
    const reply = deferred<Appearance>();

    const observer = new MutationObserver(client, {
      mutationFn: () => reply.promise,
      ...appearanceSaves(client, sessionKey),
    });

    observer.mutate(change).catch(() => undefined);

    return {
      succeed: () => {
        stored = { ...stored, ...change };
        reply.resolve(stored);
      },
      fail: () => reply.reject(new Error('lost')),
    };
  };

  const shown = () => client.getQueryData(sessionKey)?.appearance;

  return { client, reads, answerRead, save, shown, stored: () => stored };
};

describe('appearance saves', () => {
  it('reads the session again when two saves settle together and one fails', async () => {
    const { reads, answerRead, save, shown, stored } = account();
    const layout = save({ layout: 'notch' });
    const color = save({ frameColor: 'forest' });

    await flush();
    expect(shown()).toMatchObject({ layout: 'notch', frameColor: 'forest' });

    layout.succeed();
    color.fail();
    await flush();

    expect(reads).toHaveLength(1);
    answerRead(0);
    await flush();
    expect(shown()).toEqual(stored());
    expect(shown()).toMatchObject({ layout: 'notch', frameColor: 'indigo' });
  });

  it('drops a session read that started before a save', async () => {
    const { client, reads, answerRead, save, shown } = account();

    void client.refetchQueries({ queryKey: sessionKey });
    await flush();
    const color = save({ frameColor: 'plum' });

    await flush();
    // The early read answers with the account before the save, too late to count.
    answerRead(0);
    color.succeed();
    await flush();
    expect(shown()?.frameColor).toBe('plum');

    expect(reads).toHaveLength(2);
    answerRead(1);
    await flush();
    expect(shown()?.frameColor).toBe('plum');
  });
});
