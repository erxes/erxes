import type { ComponentProps } from 'react';
import { useEmployeeRuns } from '~/modules/assistant/employeeRuns';
import { useChatEmployee } from '~/modules/assistant/sharedChat';
import { LiveRun } from './EmployeeRun';
import { MessageList } from './MessageList';
import { ChatRunsContext } from './runsContext';
import { useTyping } from './typing';
import { oldestFirst, useMessages } from './useChat';

/** A direct chat with an AI employee: its messages, with the steps behind each answer. */
export const EmployeeMessages = ({
  employeeId,
  channel,
  ...list
}: ComponentProps<typeof MessageList> & { employeeId: string }) => {
  const agent = useChatEmployee(employeeId);
  const messages = oldestFirst(useMessages(channel.id).data?.pages);
  const writers = useTyping({ channelId: channel.id, threadId: null, messages });
  const working = writers.some(({ userId }) => userId === employeeId);
  const { runs, live } = useEmployeeRuns(channel, messages, working);
  const threadId = channel.assistantThreadId;

  return (
    <ChatRunsContext value={agent && { agent, runs }}>
      <MessageList
        channel={channel}
        {...list}
        doing={
          agent &&
          threadId && (
            <LiveRun run={live} agent={agent} channelId={channel.id} threadId={threadId} />
          )
        }
      />
    </ChatRunsContext>
  );
};
