import { orpc } from '@erxes/core-contract/client';
import { useEffect } from 'react';

/** A hidden tab can keep streaming. Only acknowledge the reply when the member sees it. */
export const useSeenReply = (id: string | null, answer: number | undefined) => {
  useEffect(() => {
    if (!id || !answer) return;
    let sent = false;

    const seen = () => {
      if (sent || document.visibilityState !== 'visible' || !document.hasFocus()) return;
      sent = true;
      void orpc.assistant.seenReply.call({ id, answer }).catch(() => {
        sent = false;
      });
    };

    seen();
    window.addEventListener('focus', seen);
    document.addEventListener('visibilitychange', seen);

    return () => {
      window.removeEventListener('focus', seen);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [id, answer]);
};
