import { matchQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useRef } from 'react';
import type { CanvasFile } from '../artifacts/ArtifactCanvas';
import { transcriptOf, type ViewLike } from '../transcriptRows';
import { conversationOptions, shownView } from '../useThread';

const filesOf = (view: ViewLike): CanvasFile[] =>
  transcriptOf(view).messages.flatMap((message) =>
    message.role === 'assistant'
      ? message.rows.flatMap((row) =>
          row.kind === 'artifact' ? [{ key: row.key, artifact: row.artifact }] : [],
        )
      : [],
  );

/**
 * The files the chat's replies made. `onMade` hears of one a reply makes while the chat is open;
 * those the chat already had wait for a click.
 */
export const useCanvas = (threadId: string | null, onMade: (file: CanvasFile) => void) => {
  const client = useQueryClient();
  const watch = useQuery(conversationOptions(threadId));
  /** The files known so far; null until an earlier chat has loaded. */
  const known = useRef<Set<string> | null>(threadId === null ? new Set() : null);

  /** Notes the files in the conversation's latest part, and returns those before and now. */
  const look = useEffectEvent(() => {
    const window = client.getQueryData(conversationOptions(threadId).queryKey)?.window;
    const before = known.current;
    const live = window ? filesOf(window) : [];

    if (window) known.current = new Set([...(before ?? []), ...live.map(({ key }) => key)]);

    return { before, live };
  });

  const onReply = useEffectEvent(() => {
    const { before, live } = look();
    const made = before && live.findLast(({ key }) => !before.has(key));

    if (made) onMade(made);
  });

  const watched = useEffectEvent((query: Parameters<typeof matchQuery>[1]) =>
    matchQuery({ queryKey: conversationOptions(threadId).queryKey, exact: true }, query),
  );

  useEffect(() => {
    look();

    return client.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && watched(event.query)) onReply();
    });
  }, [client]);

  return filesOf(shownView(watch.data));
};
