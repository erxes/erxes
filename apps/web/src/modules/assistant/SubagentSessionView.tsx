import type { AssistantSubagent } from '@erxes/core-contract/assistantEntries';
import { useQuery } from '@tanstack/react-query';
import { IconArrowLeft } from '@tabler/icons-react';
import { Badge, buttonVariants, cn, Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { Transcript } from './Transcript';
import { TranscriptFooter } from './TranscriptFooter';
import { type TranscriptMessage, transcriptOf, type ViewLike } from './transcriptRows';
import { useHistory } from './useHistory';
import { useSubagent } from './useSubagents';
import { conversationOptions, shownView } from './useThread';
import { LiveDot } from './works/AgentSteps';

type Status = AssistantSubagent['status'];

const DOTS = { done: 'bg-success', failed: 'bg-destructive' } as const;

const StatusMark = ({ status }: { status: Status }) => {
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

const Header = ({
  row,
  parentName,
  parentPath,
}: {
  row: AssistantSubagent | null | undefined;
  parentName: string;
  parentPath: string;
}) => {
  const { t } = useTranslation('assistant');
  const back = t('subagent.back', 'Back to {{name}}', { name: parentName });

  return (
    <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2">
      <Link
        to={parentPath}
        className={cn(
          buttonVariants({ variant: 'ghost', tone: 'muted', size: 'sm' }),
          'max-w-full min-w-0',
        )}
      >
        <IconArrowLeft aria-hidden />
        <span className="truncate">{back}</span>
      </Link>
      <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
        {row?.title ?? t('subagent.untitled', 'Sub-agent')}
      </h2>
      {row && <StatusMark status={row.status} />}
      <Badge variant="secondary" size="sm">
        {t('subagent.temporary', 'Temporary sub-agent')}
      </Badge>
    </header>
  );
};

const TaskEntry = z.object({
  id: z.number(),
  model: z.tuple([z.object({ role: z.literal('user'), content: z.string() })]),
});

/** The task the orchestrator gave, as the message the sub-agent's work answers. */
const taskIn = (view: ViewLike): TranscriptMessage[] => {
  const task = TaskEntry.safeParse(view.entries[0]).data;

  return task
    ? [
        {
          role: 'user',
          key: String(task.id),
          parts: [{ type: 'text', text: task.model[0].content }],
          postedBy: null,
        },
      ]
    : [];
};

const nothing = () => undefined;

/**
 * A temporary sub-agent's own conversation as it works, to read only: it answers to the chat that
 * started it. The address names it: `?thread=<id>&sub=<conversation>`.
 */
export const SubagentSessionView = ({
  threadId,
  conversationId,
  parentName,
  parentPath,
}: {
  threadId: string;
  conversationId: number;
  parentName: string;
  parentPath: string;
}) => {
  const row = useSubagent(threadId, conversationId).data;
  const watch = useQuery(conversationOptions(threadId, conversationId));
  const view = shownView(watch.data);
  const transcript = transcriptOf(view);
  const messages = [...taskIn(view), ...transcript.messages];
  const history = useHistory(threadId, watch.data, messages, conversationId);
  const busy = transcript.running;

  return (
    <section
      aria-label={row?.title}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
      data-testid="subagent-session"
    >
      <Header row={row} parentName={parentName} parentPath={parentPath} />
      {watch.isPending ? (
        <div className="flex flex-1 items-center justify-center">
          <Spinner />
        </div>
      ) : (
        <Transcript
          messages={messages}
          history={history}
          footer={
            <TranscriptFooter
              view={{
                busy,
                transcript: { ...transcript, messages },
                watch,
                sendError: null,
                retry: nothing,
              }}
            />
          }
          actions={{ busy, onAction: nothing, onAsk: nothing }}
        />
      )}
    </section>
  );
};
