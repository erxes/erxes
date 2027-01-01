import type { MemoryNote } from '@erxes/core-contract/memoryNote';
import { IconBrain } from '@tabler/icons-react';
import { Button, cn } from 'erxes-ui';
import { use, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCan } from '~/modules/auth/session';
import { MemoryDialog } from '~/modules/settings/agentMind/MemoryDialog';
import {
  type MemoryStore,
  useAgentMemory,
  useAssistantMemory,
} from '~/modules/settings/agentMind/mindStores';
import { ChatAgentContext } from './chatAgent';
import { useSharedChat } from './sharedChat';

const Fact = ({
  note,
  text,
  undone = false,
  children,
}: {
  note: MemoryNote;
  text: string;
  undone?: boolean;
  children?: React.ReactNode;
}) => {
  const { t } = useTranslation('assistant');

  return (
    <div className="flex min-w-0 items-start gap-2 text-sm">
      <IconBrain aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <p className={cn('min-w-0 flex-1', undone && 'text-muted-foreground line-through')}>
        <span className="text-muted-foreground">
          {note.content === null ? t('memory.forgot', 'Forgot:') : t('memory.learned', 'Learned:')}
        </span>{' '}
        {text}
      </p>
      {children}
    </div>
  );
};

/**
 * What the agent remembers now under the note's fact, which may have been changed since. One that
 * was forgotten and brought back has another id under the same key.
 */
const nowOf = (note: MemoryNote, { rows }: MemoryStore) =>
  rows?.find((row) => row.id === note.id) ??
  rows?.find((row) => row.key === note.key && !row.customerId);

const OwnFact = ({ note, store }: { note: MemoryNote; store: MemoryStore }) => {
  const { t } = useTranslation('assistant');
  const [editing, setEditing] = useState(false);
  const now = nowOf(note, store);

  /** Undo saves under the note's key: a fact renamed since would stay beside it. */
  const holds = (content: string | null) =>
    (now?.content ?? null) === content && (now?.key ?? note.key) === note.key;

  const undone = store.rows !== undefined && !store.refreshing && holds(note.before);

  const undo = () => {
    if (note.before !== null) store.save({ key: note.key, content: note.before });
    else if (now) store.remove(now.id);
  };

  return (
    <Fact
      note={note}
      text={(undone ? null : now?.content) ?? note.content ?? note.before ?? note.key}
      undone={undone}
    >
      <div className="-my-1 flex shrink-0 items-center gap-0.5">
        {undone && (
          <span className="py-1 text-muted-foreground">{t('memory.undone', 'Undone')}</span>
        )}
        {!undone && now && (
          <Button variant="ghost" size="sm" tone="muted" onClick={() => setEditing(true)}>
            {t('memory.edit', 'Edit')}
          </Button>
        )}
        {!undone && holds(note.content) && (
          <Button
            variant="ghost"
            size="sm"
            tone="muted"
            disabled={store.busy || store.loading || store.refreshing}
            onClick={undo}
          >
            {t('memory.undo', 'Undo')}
          </Button>
        )}
      </div>
      <MemoryDialog
        open={editing}
        memory={now ?? null}
        busy={store.busy}
        onSave={(draft) => store.save(draft, () => setEditing(false))}
        onClose={() => setEditing(false)}
      />
    </Fact>
  );
};

const MyFact = ({ note }: { note: MemoryNote }) => (
  <OwnFact note={note} store={useAssistantMemory()} />
);

const EmployeeFact = ({ note, agentId }: { note: MemoryNote; agentId: string }) => (
  <OwnFact note={note} store={useAgentMemory(agentId, true)} />
);

/**
 * A fact the reply learned or forgot, as the agent has it now: who may change what it remembers
 * edits it here or undoes it. `settled` once the reply that learned it ended.
 */
export const MemoryRow = ({ note, settled }: { note: MemoryNote; settled: boolean }) => {
  const employee = useSharedChat()?.agent;
  const plugins = use(ChatAgentContext) !== null && !employee;
  const mayEdit = useCan()('assistant.manage') || !employee;

  if (!settled || plugins || !mayEdit)
    return <Fact note={note} text={note.content ?? note.before ?? note.key} />;

  return employee ? <EmployeeFact note={note} agentId={employee.id} /> : <MyFact note={note} />;
};
