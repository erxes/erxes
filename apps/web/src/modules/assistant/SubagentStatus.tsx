import type { AssistantSubagent } from '@erxes/core-contract/assistantEntries';
import { cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { LiveDot } from './works/AgentSteps';

type Status = AssistantSubagent['status'];

const DOTS = { done: 'bg-success', failed: 'bg-destructive' } as const;

/** How a sub-agent stands: a dot, which pulses while it works, and the word. */
export const SubagentStatus = ({ status }: { status: Status }) => {
  const { t } = useTranslation('assistant');

  const labels: Record<Status, string> = {
    working: t('subagent.working', 'Working'),
    done: t('subagent.done', 'Done'),
    failed: t('subagent.failed', 'Failed'),
  };

  return (
    <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
      {status === 'working' ? (
        <LiveDot />
      ) : (
        <span aria-hidden className={cn('size-2 rounded-full', DOTS[status])} />
      )}
      {labels[status]}
    </span>
  );
};
