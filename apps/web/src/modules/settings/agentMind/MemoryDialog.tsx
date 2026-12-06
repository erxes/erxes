import type { AgentMemory } from '@erxes/core-contract/agentMemory';
import { Button, Dialog, Input, Label, Spinner } from 'erxes-ui';
import { type SubmitEvent, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Dialog.Header>
        <Dialog.Title>
          {memory ? t('edit-fact', 'Edit fact') : t('add-fact', 'Add fact')}
        </Dialog.Title>
        <Dialog.Description className="sr-only">{t('fact', 'Fact')}</Dialog.Description>
      </Dialog.Header>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={factId}>{t('fact', 'Fact')}</Label>
        <Input
          id={factId}
          maxLength={500}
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
          placeholder={t('topic-placeholder', 'auto')}
          onChange={(event) =>
            setKey(event.target.value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-'))
          }
        />
      </div>
      <Dialog.Footer>
        <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
          {t('cancel', 'Cancel')}
        </Button>
        <Button type="submit" disabled={busy || !content.trim()}>
          {busy && <Spinner size="sm" />}
          {t('save', 'Save')}
        </Button>
      </Dialog.Footer>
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
    <Dialog.Content className="max-w-md">
      {open && <MemoryForm memory={memory} busy={busy} onSave={onSave} onClose={onClose} />}
    </Dialog.Content>
  </Dialog>
);
