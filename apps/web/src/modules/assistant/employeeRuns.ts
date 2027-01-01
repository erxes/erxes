import { AssistantChatMessage, type ChatMessage } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { skipToken, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { firstPageOnReturn, useEveryPage } from '~/lib/cursorList';
import { liveOptions } from '~/lib/live';
import { memberSide } from './memberSide';
import { type TranscriptMessage, transcriptOf, type ViewLike } from './transcriptRows';
import { conversationOptions, shownView } from './useThread';

/** What an AI employee did for one message of its direct chat: its steps, its plan, what it learned. */
export type EmployeeRun = Extract<TranscriptMessage, { role: 'assistant' }>;

interface EmployeeRuns {
  /** By the chat message that answers, else by the one it was for: stopped, or joined by the next. */
  runs: Map<string, EmployeeRun>;
  live: EmployeeRun | null;
  /** What could not be read of the thread. */
  failed: { error: Error | null; refetch: () => unknown } | null;
}

const askedIn = (message: TranscriptMessage | undefined) =>
  message?.role === 'user'
    ? message.parts.flatMap(
        (part) =>
          (part.type === 'data-chat' &&
            AssistantChatMessage.safeParse(part['data']).data?.messageId) ||
          [],
      )[0]
    : undefined;

const employeeRunsOf = (
  threadId: string,
  view: ViewLike,
  messages: Pick<ChatMessage, 'id' | 'answerId'>[],
) => {
  const { messages: transcript, running } = transcriptOf(view);
  const answers = new Map(messages.map(({ id, answerId }) => [answerId, id]));
  const last = transcript.at(-1);
  const live = running && last?.role === 'assistant' ? last : null;

  const runs = transcript.flatMap((run, index): [string, EmployeeRun][] => {
    if (run.role === 'user' || run === live) return [];

    const shownAt = answers.get(`${threadId}:${run.entryId}`) ?? askedIn(transcript[index - 1]);

    return shownAt ? [[shownAt, run]] : [];
  });

  return { runs: new Map(runs), live };
};

const ENTRIES = 100;

interface EntriesPage {
  /** The newest first. */
  entries: { id: number; kind: string; data?: unknown }[];
  more: boolean;
}

const olderThan = firstPageOnReturn(({ entries, more }: EntriesPage) => {
  const oldest = entries.at(-1);

  return more && oldest ? oldest.id - 1 : undefined;
});

/** Whether the entries hold the whole run behind every answer on screen, from its question on. */
const reaches = (
  entries: EntriesPage['entries'],
  threadId: string | null,
  messages: Pick<ChatMessage, 'answerId'>[],
) => {
  const asked = entries.findLast((entry) => memberSide(entry))?.id ?? Infinity;

  return messages.every(
    ({ answerId }) =>
      !answerId?.startsWith(`${threadId}:`) || Number(answerId.split(':').at(-1)) > asked,
  );
};

/**
 * What the AI employee does and did in the thread behind a direct chat. It is followed while it
 * works; at rest only read, so the server that gets the next message may open it.
 */
export const useEmployeeRuns = (
  { id, assistantThreadId: threadId }: { id: string; assistantThreadId: string | null },
  messages: Pick<ChatMessage, 'id' | 'answerId'>[],
  working: boolean,
): EmployeeRuns => {
  const followed = useQuery(conversationOptions(working ? threadId : null));

  const read = useInfiniteQuery(
    orpc.assistant.entries.infiniteOptions({
      input: threadId
        ? (maxEntryId: number | undefined) => ({ id: threadId, limit: ENTRIES, maxEntryId })
        : skipToken,
      initialPageParam: undefined,
      getNextPageParam: olderThan,
      select: ({ pages }) => pages.flatMap((page) => page.entries),
      ...liveOptions([`chat:${id}`]),
    }),
  );

  const { data: entries = [], hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = read;

  // The chat shows older messages as the member scrolls up, and each needs what was done for it.
  useEveryPage({
    hasNextPage: hasNextPage && !reaches(entries, threadId, messages),
    isFetching,
    isFetchNextPageError,
    fetchNextPage,
  });

  const now = shownView(working ? followed.data : null);
  const followedFrom = now.entries[0]?.id ?? Infinity;
  const before = entries.filter((entry) => entry.id < followedFrom).toReversed();

  return {
    ...employeeRunsOf(
      threadId ?? '',
      { entries: [...before, ...now.entries], docs: now.docs },
      messages,
    ),
    failed: [read, ...(working ? [followed] : [])].find(({ isError }) => isError) ?? null,
  };
};
