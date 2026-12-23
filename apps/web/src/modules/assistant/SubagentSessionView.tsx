import type { AssistantSubagent } from '@erxes/core-contract/assistantEntries';
import { useQuery } from '@tanstack/react-query';
import { IconArrowLeft } from '@tabler/icons-react';
import { Badge, buttonVariants, cn, Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { SubagentStatus } from './SubagentStatus';
import { Transcript } from './Transcript';
import { TranscriptFooter } from './TranscriptFooter';
import { type TranscriptMessage, transcriptOf, type ViewLike } from './transcriptRows';
import { useHistory } from './useHistory';
import { useSubagent } from './useSubagents';
import { conversationOptions, shownView } from './useThread';

/** The chat that started the sub-agent, which the session stands in for on a narrow screen. */
interface Parent {
  name: string;
  path: string;
}

const Back = ({ name, path }: Parent) => {
  const { t } = useTranslation('assistant');

  return (
    <Link
      to={path}
      className={cn(
        buttonVariants({ variant: 'ghost', tone: 'muted', size: 'sm' }),
        'max-w-full min-w-0',
      )}
    >
      <IconArrowLeft aria-hidden />
      <span className="truncate">{t('subagent.back', 'Back to {{name}}', { name })}</span>
    </Link>
  );
};

const Header = ({ row, parent }: { row: AssistantSubagent | undefined; parent: Parent | null }) => {
  const { t } = useTranslation('assistant');

  return (
    <header
      className={cn(
        'flex shrink-0 items-center gap-x-3 gap-y-1 border-b',
        parent ? 'min-h-14 flex-wrap px-3 py-2' : 'h-9 px-4',
      )}
    >
      {parent && <Back {...parent} />}
      <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
        {row?.title ?? t('subagent.untitled', 'Sub-agent')}
      </h2>
      {row && <SubagentStatus status={row.status} />}
      {parent && (
        <Badge variant="secondary" size="sm">
          {t('subagent.temporary', 'Temporary sub-agent')}
        </Badge>
      )}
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
 * started it. It sits in the panel beside that chat, or with `parent` takes its place.
 */
export const SubagentSessionView = ({
  threadId,
  conversationId,
  parent = null,
}: {
  threadId: string;
  conversationId: number;
  parent?: Parent | null;
}) => {
  const row = useSubagent(threadId, conversationId);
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
      <Header row={row} parent={parent} />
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
