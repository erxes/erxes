import type { ChatCall } from '@erxes/core-contract';
import { isApiError, orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { leaveFromClosingTab } from './currentCall';

/** The server counts someone silent for 75 seconds as gone. */
const SIGN_OF_LIFE_MS = 20_000;

/** How soon to ask whether a call missing from the live list is over. */
const ASK_AGAIN_MS = 1000;

/**
 * Tells the server the member is still in the call, and answers whether it is over. `listed`
 * turning false, once the call left the live list, asks sooner.
 */
export const useCallOver = (id: string, listed: boolean) => {
  const seen = useQuery(
    orpc.chatCalls.seen.queryOptions({
      input: { id },
      refetchInterval: listed ? SIGN_OF_LIFE_MS : ASK_AGAIN_MS,
      refetchIntervalInBackground: true,
      gcTime: 0,
      retry: false,
    }),
  );

  useEffect(() => {
    const leave = () => leaveFromClosingTab(id);

    window.addEventListener('pagehide', leave);

    return () => window.removeEventListener('pagehide', leave);
  }, [id]);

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
