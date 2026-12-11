import { matchQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import type { CardRow } from './cardRows';
import { requestPageAction } from './pageActionQueue';
import { isOnPath } from './pageMap';
import { transcriptOf } from './transcriptRows';
import { conversationOptions, shownView } from './useThread';

type PageActionRow = Extract<CardRow, { kind: 'pageAction' }>;

interface Armed {
  threadId: string | null;
  from: number;
}

/**
 * Runs the newest page action of a reply to what the member sent here, once, when the member is
 * on its page. Replies loaded from history only show their cards. Call `arm` on each send.
 */
export const useLivePageActions = (threadId: string | null) => {
  const client = useQueryClient();
  const { pathname } = useLocation();
  const armed = useRef<Armed | null>(null);
  const ran = useRef(new Set<string>());

  const onReply = useEffectEvent(() => {
    const from = armed.current;

    if (!threadId || !from || (from.threadId ?? threadId) !== threadId) return;

    const data = client.getQueryData(conversationOptions(threadId).queryKey);

    const fresh = transcriptOf(shownView(data))
      .messages.slice(from.from)
      .flatMap((message) => (message.role === 'assistant' ? message.rows : []))
      .filter((row): row is PageActionRow => row.kind === 'pageAction')
      .filter((row) => !ran.current.has(row.key));

    fresh.forEach((row) => ran.current.add(row.key));

    const newest = fresh.at(-1);

    if (newest && newest.action.kind !== 'open' && isOnPath(newest.action, pathname)) {
      requestPageAction({ key: newest.key, rowKey: newest.key, action: newest.action });
    }
  });

  const watched = useEffectEvent((query: Parameters<typeof matchQuery>[1]) =>
    matchQuery({ queryKey: conversationOptions(threadId).queryKey, exact: true }, query),
  );

  useEffect(
    () =>
      client.getQueryCache().subscribe((event) => {
        if (event.type === 'updated' && watched(event.query)) onReply();
      }),
    [client],
  );

  return (from: number) => {
    armed.current = { threadId, from };
  };
};
