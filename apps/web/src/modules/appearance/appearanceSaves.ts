import type { Appearance } from '@erxes/core-contract/authAppearance';
import type { DataTag, QueryClient, QueryKey } from '@tanstack/react-query';

/** Appearance saves still on their way, across every hook that saves one. */
let saving = 0;

/**
 * How an appearance save keeps the session in step: the change shows at once, a session read
 * already on its way (which may predate the save) is dropped, and once the last save settles —
 * saved or failed, in any order — the session is read again so it ends on what the account holds.
 */
export const appearanceSaves = <Session extends { appearance: Appearance }, ReadError>(
  client: QueryClient,
  sessionKey: DataTag<QueryKey, Session, ReadError>,
) => ({
  onMutate: async (change: Partial<Appearance>) => {
    saving += 1;
    await client.cancelQueries({ queryKey: sessionKey });
    client.setQueryData(sessionKey, (session) =>
      session ? { ...session, appearance: { ...session.appearance, ...change } } : session,
    );
  },
  onSettled: () => {
    saving -= 1;

    return saving > 0 ? undefined : client.invalidateQueries({ queryKey: sessionKey });
  },
});
