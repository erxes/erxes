import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconPlayerStopFilled } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ChatAgentContext, madeChatAgent, type TeamAgent } from '~/modules/assistant/chatAgent';
import type { EmployeeRun } from '~/modules/assistant/employeeRuns';
import { ApprovalRow } from '~/modules/assistant/changes/ApprovalRow';
import { UndoRow } from '~/modules/assistant/changes/UndoRow';
import { MemoryRow } from '~/modules/assistant/MemoryRow';
import { PlanCard } from '~/modules/assistant/PlanCard';
import { RunTrace } from '~/modules/assistant/RunTrace';
import { SharedChatContext } from '~/modules/assistant/sharedChat';
import { useStoppedTyping } from './typing';
import { TypingDots } from './TypingDots';

/** An AI employee's plan, what it learned and changed, and its steps only while it takes them. */
export const RunParts = ({
  run: { rows, plan, outcome, startedAt, endedAt },
  agent,
  live = false,
}: {
  run: EmployeeRun;
  agent: TeamAgent;
  live?: boolean;
}) => {
  const { t } = useTranslation('chat');
  const activity = rows.filter((row) => row.kind === 'thinking' || row.kind === 'steps');

  return (
    <SharedChatContext value={{ agent, starter: null }}>
      <ChatAgentContext value={madeChatAgent(agent, t('ai-employee', 'AI employee'))}>
        {plan && <PlanCard plan={plan} outcome={outcome} />}
        {live && <RunTrace rows={activity} live startedAt={startedAt} endedAt={endedAt} />}
        {live && !activity.length && <TypingDots className="h-6" />}
        {rows.map((row) => {
          if (row.kind === 'memory')
            return <MemoryRow key={row.key} note={row.note} settled={!live} />;

          return row.kind === 'approval' && <ApprovalRow key={row.key} changeId={row.changeId} />;
        })}
        {!live && <UndoRow rows={rows} startedAt={startedAt} endedAt={endedAt} />}
      </ChatAgentContext>
    </SharedChatContext>
  );
};

/** What the AI employee does now for the member, who may stop it. */
export const LiveRun = ({
  run,
  agent,
  channelId,
  threadId,
}: {
  /** Null until it took its first step. */
  run: EmployeeRun | null;
  agent: TeamAgent;
  channelId: string;
  threadId: string;
}) => {
  const { t } = useTranslation('chat');
  const { toast } = useToast();
  const client = useQueryClient();
  const stopped = useStoppedTyping();

  const stop = useMutation(
    orpc.assistant.stopThread.mutationOptions({
      onSuccess: () => {
        stopped(channelId);
        void client.invalidateQueries({ queryKey: orpc.assistant.entries.key() });
      },
      onError: (error) => toast({ variant: 'destructive', title: messageOf(error) }),
    }),
  );

  return (
    <div className="flex min-w-0 items-start gap-2">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {run ? <RunParts run={run} agent={agent} live /> : <TypingDots className="h-6" />}
      </div>
      <Button
        variant="outline"
        size="sm"
        disabled={stop.isPending}
        onClick={() => stop.mutate({ id: threadId })}
      >
        <IconPlayerStopFilled />
        {t('stop', 'Stop')}
      </Button>
    </div>
  );
};
