import type { AssistantChange } from '@erxes/core-contract';
import { messageOf } from '@erxes/core-contract/client';
import { IconPencilCheck } from '@tabler/icons-react';
import { Button, cn } from 'erxes-ui';
import { use } from 'react';
import { useTranslation } from 'react-i18next';
import type { TranscriptRow } from '../transcriptRows';
import { ChangesContext, useThreadChanges, useUndoChanges } from './useChanges';

const SHOWN = 3;

/** What was done, each kind once: "Create a customer ×12 · Tag 3 customers VIP +2". */
const wordsFor = (changes: AssistantChange[]) => {
  const counts = new Map<string, number>();

  for (const { title, summary } of changes.toReversed())
    counts.set(title ?? summary, (counts.get(title ?? summary) ?? 0) + 1);

  const kinds = [...counts].map(([name, count]) => (count > 1 ? `${name} ×${count}` : name));
  const more = kinds.length - SHOWN;

  return `${kinds.slice(0, SHOWN).join(' · ')}${more > 0 ? ` +${more}` : ''}`;
};

/** Between two times of a chat, or all of a thread's. */
interface Span {
  startedAt: number | null;
  endedAt: number | null;
}

const within = ({ startedAt, endedAt }: Span, { createdAt }: AssistantChange) => {
  const at = Date.parse(createdAt);

  return startedAt !== null && endedAt !== null && at >= startedAt && at <= endedAt;
};

const Undoable = ({ threadId, span }: { threadId: string; span: Span | null }) => {
  const { t } = useTranslation('assistant');
  const query = useThreadChanges(threadId);
  const { busy, undo } = useUndoChanges(threadId);

  const changes = (query.data?.data ?? []).filter(
    (change) =>
      (change.canUndo || change.status === 'undone') && (span === null || within(span, change)),
  );

  const undone = !changes.some(({ canUndo }) => canUndo);

  if (query.isError)
    return (
      <p role="alert" className="text-sm text-destructive-text">
        {messageOf(query.error)}
      </p>
    );

  if (!changes.length) return null;

  return (
    <div className="flex min-w-0 items-start gap-2 text-sm">
      <IconPencilCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <p className={cn('min-w-0 flex-1', undone && 'text-muted-foreground line-through')}>
        <span className="text-muted-foreground">{t('changes.changed', 'Changed:')}</span>{' '}
        {wordsFor(changes)}
      </p>
      {undone ? (
        <span className="shrink-0 text-muted-foreground">{t('memory.undone', 'Undone')}</span>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          tone="muted"
          className="-my-1 shrink-0"
          disabled={busy}
          onClick={() => undo(changes)}
        >
          {t('memory.undo', 'Undo')}
        </Button>
      )}
    </div>
  );
};

const CHANGING_TOOLS = new Set(['callApi', 'runCode', 'runSubagent']);

const mayChange = (rows: TranscriptRow[]) =>
  rows.some(
    (row) =>
      row.kind === 'approval' ||
      (row.kind === 'steps' && row.steps.some(({ tool }) => CHANGING_TOOLS.has(tool))),
  );

/** What an agent's run changed, which the member can take back in one press. */
export const UndoRow = ({ rows, ...span }: Span & { rows: TranscriptRow[] }) => {
  const chat = use(ChangesContext);

  return chat && mayChange(rows) && <Undoable threadId={chat.threadId} span={span} />;
};

/** All that an AI employee changed in a work's thread. */
export const UndoWork = ({ threadId }: { threadId: string }) => (
  <Undoable threadId={threadId} span={null} />
);
