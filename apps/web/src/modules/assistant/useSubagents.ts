import type { AssistantSubagent } from '@erxes/core-contract/assistantEntries';
import { orpc } from '@erxes/core-contract/client';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useCan } from '~/modules/auth/session';
import type { TranscriptMessage } from './transcriptRows';

const WORKING_MS = 2500;

const IDLE_MS = 10_000;

const pollEvery = (rows: AssistantSubagent[] | undefined) =>
  rows?.some(({ status }) => status === 'working') ? WORKING_MS : IDLE_MS;

/** The sub-agents at work in any of the member's chats; a hidden tab stops asking. */
export const useActiveSubagents = () => {
  const chats = useCan()('assistant.chat');

  return useQuery(
    orpc.assistant.subagents.queryOptions({
      input: chats ? { status: 'working' } : skipToken,
      select: ({ data }) => data,
      refetchInterval: (query) => pollEvery(query.state.data?.data),
    }),
  );
};

/** A chat's sub-agents, those at work and those that ended, the latest first. */
export const useChatSubagents = (threadId: string | null) =>
  useQuery(
    orpc.assistant.subagents.queryOptions({
      input: threadId === null ? skipToken : { threadId },
      select: ({ data }) => data,
      refetchInterval: (query) => pollEvery(query.state.data?.data),
    }),
  );

/** One sub-agent of a chat, asked again until it ends. */
export const useSubagent = (threadId: string, conversationId: number) =>
  useChatSubagents(threadId).data?.find((row) => row.conversationId === conversationId);

/** Every sub-agent a transcript names, with how its call stands. */
const delegationsIn = (messages: TranscriptMessage[]) =>
  messages
    .flatMap((message) => (message.role === 'assistant' ? message.rows : []))
    .flatMap((row) => (row.kind === 'steps' ? row.steps : []))
    .flatMap(({ conversationId, status }) =>
      conversationId === null ? [] : [`${conversationId}:${status}`],
    )
    .join();

/** Asks for the working sub-agents again as the chat's start and end, sooner than the polling. */
export const useSubagentRefresh = ({
  messages,
  running,
}: {
  messages: TranscriptMessage[];
  running: boolean;
}) => {
  const client = useQueryClient();
  const delegations = delegationsIn(messages);
  const now = delegations && `${running}|${delegations}`;
  const before = useRef(now);

  useEffect(() => {
    if (before.current === now) return;

    before.current = now;
    void client.invalidateQueries({ queryKey: orpc.assistant.subagents.key() });
  }, [client, now]);
};
