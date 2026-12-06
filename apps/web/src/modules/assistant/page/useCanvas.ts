import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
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
 * The chat's files and the one its canvas shows. A file a reply makes while the chat is open
 * opens there by itself; the files a chat already had wait for a click.
 */
export const useCanvas = (threadId: string | null) => {
  const watch = useQuery(conversationOptions(threadId));
  const loaded = threadId === null || watch.status !== 'pending';
  const files = filesOf(shownView(watch.data));
  const live = filesOf(watch.data?.window ?? shownView(null)).map((file) => file.key);
  const keys = files.map((file) => file.key);
  const [seen, setSeen] = useState<string[] | null>(null);
  const [shownKey, setShownKey] = useState<string | null>(null);

  if (loaded && (seen === null || keys.some((key) => !seen.includes(key)))) {
    const fresh =
      seen === null ? undefined : keys.findLast((key) => !seen.includes(key) && live.includes(key));

    setSeen(keys);

    if (fresh) setShownKey(fresh);
  }

  return {
    files,
    shown: files.find((file) => file.key === shownKey) ?? null,
    show: setShownKey,
    close: () => setShownKey(null),
  };
};
