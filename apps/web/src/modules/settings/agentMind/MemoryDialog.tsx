import type { AgentMemory } from '@erxes/core-contract/agentMemory';
import { MEMORY_CONTENT_MAX } from '@erxes/core-contract/memoryLimits';
import { IconBrain } from '@tabler/icons-react';
import { Dialog, Input, Label, Textarea } from 'erxes-ui';
import { type SubmitEvent, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MindDialogFooter, MindDialogHeader } from './mindParts';
import type { MemoryDraft } from './mindStores';

const MemoryForm = ({
  memory,
  busy,
  onSave,
  onClose,
}: {
  memory: AgentMemory | null;
  busy: boolean;
  onSave: (draft: MemoryDraft) => void;
  onClose: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });
  const [content, setContent] = useState(memory?.content ?? '');
  const [key, setKey] = useState(memory?.key ?? '');
  const factId = useId();
  const topicId = useId();

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!content.trim()) return;

    onSave({
      ...(memory ? { memoryId: memory.id } : {}),
      ...(key.trim() ? { key: key.trim() } : {}),
      content: content.trim(),
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col" noValidate>
      <MindDialogHeader
        icon={IconBrain}
        title={memory ? t('edit-fact', 'Edit fact') : t('add-fact', 'Add fact')}
      />
      <div className="flex flex-col gap-5 py-5">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={factId}>{t('fact', 'Fact')}</Label>
          <Textarea
            id={factId}
            rows={3}
            maxLength={MEMORY_CONTENT_MAX}
            value={content}
            placeholder={t('fact-placeholder', 'Always quote prices in MNT')}
            onChange={(event) => setContent(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={topicId}>{t('topic', 'Topic')}</Label>
          <Input
            id={topicId}
            maxLength={64}
            value={key}
            text="code"
            placeholder={t('topic-placeholder', 'auto')}
            onChange={(event) =>
              setKey(event.target.value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-'))
            }
          />
        </div>
      </div>
      <MindDialogFooter busy={busy} ready={Boolean(content.trim())} onClose={onClose} />
    </form>
  );
};

export const MemoryDialog = ({
  open,
  memory,
  busy,
  onSave,
  onClose,
}: {
  open: boolean;
  memory: AgentMemory | null;
  busy: boolean;
  onSave: (draft: MemoryDraft) => void;
  onClose: () => void;
}) => (
  <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
    <Dialog.Content className="max-w-xl">
      {open && <MemoryForm memory={memory} busy={busy} onSave={onSave} onClose={onClose} />}
    </Dialog.Content>
  </Dialog>
);
