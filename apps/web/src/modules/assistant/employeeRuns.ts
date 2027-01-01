import { AssistantChatMessage, type ChatMessage } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { skipToken, useQuery } from '@tanstack/react-query';
import { liveOptions } from '~/lib/live';
import { type TranscriptMessage, transcriptOf, type ViewLike } from './transcriptRows';
import { conversationOptions, shownView } from './useThread';

/** What an AI employee did for one message of its direct chat: its steps, its plan, what it learned. */
export type EmployeeRun = Extract<TranscriptMessage, { role: 'assistant' }>;

interface EmployeeRuns {
  /** By the chat message that answers, else by the one it was for: stopped, or joined by the next. */
  runs: Map<string, EmployeeRun>;
  live: EmployeeRun | null;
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
): EmployeeRuns => {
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

/** As many of the thread's latest entries as the chat's first page of messages can name. */
const ENTRIES = 100;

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

  const read = useQuery(
    orpc.assistant.entries.queryOptions({
      input: threadId ? { id: threadId, limit: ENTRIES } : skipToken,
      ...liveOptions([`chat:${id}`]),
    }),
  );

  const view =
    working && followed.data
      ? shownView(followed.data)
      : { entries: read.data?.entries.toReversed() ?? [], docs: {} };

  return employeeRunsOf(threadId ?? '', view, messages);
};
