import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { CanvasFile } from '../artifacts/ArtifactCanvas';
import { transcriptOf } from '../transcriptRows';
import { conversationOptions } from '../useThread';

const EMPTY_VIEW = { entries: [], docs: {} };

/**
 * The chat's files and the one its canvas shows. A file a reply makes while the chat is open
 * opens there by itself; the files a chat already had wait for a click.
 */
export const useCanvas = (threadId: string | null) => {
  const watch = useQuery(conversationOptions(threadId));
  const loaded = threadId === null || watch.status !== 'pending';

  const files: CanvasFile[] = transcriptOf(watch.data ?? EMPTY_VIEW).messages.flatMap((message) =>
    message.role === 'assistant'
      ? message.rows.flatMap((row) =>
          row.kind === 'artifact' ? [{ key: row.key, artifact: row.artifact }] : [],
        )
      : [],
  );

  const keys = files.map((file) => file.key);
  const [seen, setSeen] = useState<string[] | null>(null);
  const [shownKey, setShownKey] = useState<string | null>(null);

  if (loaded && (seen === null || keys.some((key) => !seen.includes(key)))) {
    const fresh = seen === null ? undefined : keys.findLast((key) => !seen.includes(key));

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
