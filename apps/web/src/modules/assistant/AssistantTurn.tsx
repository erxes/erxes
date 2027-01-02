import { cn, Spinner } from 'erxes-ui';
import { lazy, Suspense } from 'react';
import { AgentByline, BESIDE_FACE } from './AgentByline';
import { ApprovalRow } from './changes/ApprovalRow';
import { UndoRow } from './changes/UndoRow';
import { CopyButton } from './CopyButton';
import { MemoryRow } from './MemoryRow';
import { PageActionCard } from './PageActionCard';
import { PlanCard } from './PlanCard';
import { Reply, type ReplyActions } from './Reply';
import { RunTrace } from './RunTrace';
import { useSharedChat } from './sharedChat';
import type { ActivityRow } from './stepLabels';
import { ThinkingLine } from './ThinkingLine';
import { replyText } from './messageWords';
import type { TranscriptMessage, TranscriptRow } from './transcriptRows';

const ArtifactRow = lazy(() =>
  import('./artifacts/ArtifactCard').then((module) => ({ default: module.ArtifactRow })),
);

export interface TranscriptActions extends ReplyActions {
  busy: boolean;
}

type ShownRow = Exclude<TranscriptRow, ActivityRow>;

const isActivity = (row: TranscriptRow): row is ActivityRow =>
  row.kind === 'thinking' || row.kind === 'steps';

const Row = ({
  row,
  last,
  superseded,
  actions,
}: {
  row: ShownRow;
  last: boolean;
  superseded: boolean;
  actions: TranscriptActions;
}) => {
  switch (row.kind) {
    case 'text':
      return (
        <Reply
          text={row.text}
          state={{
            streaming: row.streaming,
            working: last && actions.busy,
            live: last && !actions.busy,
            superseded,
          }}
          actions={actions}
        />
      );
    case 'artifact':
      return (
        <Suspense fallback={<Spinner />}>
          <ArtifactRow artifact={row.artifact} rowKey={row.key} />
        </Suspense>
      );
    case 'pageAction':
      return <PageActionCard action={row.action} rowKey={row.key} />;
    case 'memory':
      return <MemoryRow note={row.note} settled={!(last && actions.busy)} />;
    case 'approval':
      return <ApprovalRow changeId={row.changeId} />;
  }
};

export const WorkingRow = ({ label }: { label: string }) => (
  <p className="py-1">
    <ThinkingLine label={label} />
  </p>
);

export const AssistantTurn = ({
  message: { rows, plan, outcome, startedAt, endedAt },
  last,
  actions,
}: {
  message: Extract<TranscriptMessage, { role: 'assistant' }>;
  last: boolean;
  actions: TranscriptActions;
}) => {
  const shared = useSharedChat();
  const working = last && actions.busy;
  const activity = rows.filter(isActivity);
  const shown = rows.filter((row): row is ShownRow => !isActivity(row));
  const lastText = shown.findLast((row) => row.kind === 'text')?.key;
  const text = replyText(rows);

  return (
    <article
      aria-busy={working}
      className={cn('group/turn flex min-w-0 flex-col gap-3', shared && BESIDE_FACE)}
    >
      <AgentByline />
      {plan && <PlanCard plan={plan} outcome={outcome} />}
      <RunTrace rows={activity} live={working} startedAt={startedAt} endedAt={endedAt} />
      {shown.map((row) => (
        <div key={row.key} data-row={row.key}>
          <Row
            row={row}
            last={last}
            superseded={row.kind === 'text' && row.key !== lastText}
            actions={actions}
          />
        </div>
      ))}
      {!working && <UndoRow rows={rows} startedAt={startedAt} endedAt={endedAt} />}
      {!working && text && (
        <div
          className={cn(
            '-mt-1.5 -ml-1.5 flex text-muted-foreground transition-opacity',
            !last && 'opacity-0 group-hover/turn:opacity-100 focus-within:opacity-100',
          )}
        >
          <CopyButton text={text} />
        </div>
      )}
    </article>
  );
};
