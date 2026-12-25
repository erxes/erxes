import type { ChatCall } from '@erxes/core-contract';
import { isApiError, orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { CallSession } from './callSession';
import { leaveFromClosingTab } from './currentCall';

/** The server counts someone silent for 75 seconds as gone. */
const SIGN_OF_LIFE_MS = 20_000;

/** How soon to ask whether a call missing from the live list is over. */
const ASK_AGAIN_MS = 1000;

/**
 * Tells the server the member is still in the call and how it sounds, and answers whether it is
 * over. `listed` turning false, once the call left the live list, asks sooner. After the member
 * took the call elsewhere (`moved`), that device answers for them.
 */
export const useCallOver = (
  id: string,
  session: CallSession,
  { listed, moved }: { listed: boolean; moved: boolean },
) => {
  const seen = useQuery({
    ...orpc.chatCalls.seen.queryOptions({
      input: { id },
      enabled: !moved,
      refetchInterval: listed ? SIGN_OF_LIFE_MS : ASK_AGAIN_MS,
      refetchIntervalInBackground: true,
      gcTime: 0,
      retry: false,
    }),
    // The sign of life goes out whatever the quality report does.
    queryFn: async () =>
      orpc.chatCalls.seen.call({ id, ...(await session.quality().catch(() => ({}))) }),
  });

  useEffect(() => {
    if (moved) return;

    const leave = () => leaveFromClosingTab(id);

    window.addEventListener('pagehide', leave);

    return () => window.removeEventListener('pagehide', leave);
  }, [id, moved]);

  return isApiError(seen.error, 'CALL_ENDED');
};

/** Seconds since the call was answered; null while it rings. */
export const useCallSeconds = ({ answeredAt }: ChatCall) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);

    return () => clearInterval(timer);
  }, []);

  return answeredAt ? Math.max(0, (now - new Date(answeredAt).getTime()) / 1000) : null;
};
