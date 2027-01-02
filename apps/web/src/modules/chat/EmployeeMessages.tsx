import type { ComponentProps } from 'react';
import { QueryFailed } from '~/components/QueryState';
import { ChangesContext } from '~/modules/assistant/changes/useChanges';
import { useEmployeeRuns } from '~/modules/assistant/employeeRuns';
import { useChatEmployee } from '~/modules/assistant/sharedChat';
import { useAgents } from '~/modules/settings/agents/useTeamAgent';
import { ChannelIntro } from './ChannelIntro';
import { EmployeeGreeting } from './EmployeeGreeting';
import { LiveRun } from './EmployeeRun';
import { MessageList } from './MessageList';
import { firstJobOf, RoutineOffer } from './RoutineOffer';
import { ChatRunsContext } from './runsContext';
import { useTyping } from './typing';
import { oldestFirst, useMessages, useSendMessage } from './useChat';

/** A direct chat with an AI employee: its messages, and what it does for the next one. */
export const EmployeeMessages = ({
  employeeId,
  channel,
  ...list
}: ComponentProps<typeof MessageList> & { employeeId: string }) => {
  const agents = useAgents();
  const agent = useChatEmployee(employeeId);
  const query = useMessages(channel.id);
  const messages = oldestFirst(query.data?.pages);
  const writers = useTyping({ channelId: channel.id, threadId: null, messages });
  const working = writers.some(({ userId }) => userId === employeeId);
  const { runs, live, failed } = useEmployeeRuns(channel, messages, working);
  const threadId = channel.assistantThreadId;
  const send = useSendMessage();

  const tell = (body: string) => send.mutate({ channelId: channel.id, body });

  const changes = threadId ? { threadId, tell } : null;

  const { error, refetch } = failed ?? agents;
  const firstJob = working || query.hasNextPage ? '' : firstJobOf(messages, employeeId, runs);
  const employee = channel.people.find(({ id }) => id === employeeId);
  const begun = messages.length > 0 || send.isPending;

  return (
    <ChangesContext value={changes}>
      <ChatRunsContext value={agent && { agent, runs }}>
        <MessageList
          channel={channel}
          {...list}
          intro={
            <>
              <ChannelIntro channel={channel} />
              {employee && (
                <EmployeeGreeting
                  channel={channel}
                  employee={employee}
                  onPick={begun || !channel.canPost ? undefined : tell}
                />
              )}
            </>
          }
          doing={
            agent &&
            threadId && (
              <LiveRun run={live} agent={agent} channelId={channel.id} threadId={threadId} />
            )
          }
          offer={
            error ? (
              <QueryFailed
                error={error}
                retry={refetch}
                className="mt-3 flex-row py-0 pr-5 pl-17"
              />
            ) : (
              agent && firstJob && <RoutineOffer agent={agent} job={firstJob} />
            )
          }
        />
      </ChatRunsContext>
    </ChangesContext>
  );
};
