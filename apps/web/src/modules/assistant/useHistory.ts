import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import type { TranscriptHistory } from './Transcript';
import type { TranscriptMessage } from './transcriptRows';
import { type Followed, loadMoreHistory } from './useThread';

const BACKFILL_PAGES = 10;

export const useHistory = (
  threadId: string | null,
  data: Followed | null | undefined,
  messages: TranscriptMessage[],
  /** The sub-agent of the thread whose conversation it is; the same one while it is mounted. */
  conversationId?: number,
): TranscriptHistory => {
  const client = useQueryClient();

  const { mutate, isPending, isError, variables } = useMutation({
    mutationFn: (id: string) => loadMoreHistory(client, id, conversationId),
  });

  const backfilled = useRef({ threadId, pages: 0 });
  const view = data?.view;
  const earlier = view?.items[0]?.kind === 'earlier';
  const gap = view?.items.some((item) => item.kind === 'gap') ?? false;
  const asked = messages.some((message) => message.role === 'user');
  const failed = isError && variables === threadId;
  const ready = threadId !== null && !isPending && !failed;

  useEffect(() => {
    if (!ready || !threadId || !view) return;

    const pages = backfilled.current.threadId === threadId ? backfilled.current.pages : 0;
    const backfill = earlier && !asked && pages < BACKFILL_PAGES;

    if (!gap && !backfill) return;

    backfilled.current = { threadId, pages: backfill ? pages + 1 : pages };
    mutate(threadId);
  }, [ready, threadId, view, earlier, gap, asked, mutate]);

  return {
    more: earlier,
    loading: isPending,
    failed,
    load: () => {
      if (threadId && !isPending) mutate(threadId);
    },
  };
};
