import type { AgentSkill } from '@erxes/core-contract/agentMemory';
import { Button, Dialog, Input, Spinner, Textarea } from 'erxes-ui';
import { type ReactNode, type SubmitEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SkillDraft } from './mindStores';

const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9-]+/g, '-');

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="flex flex-col gap-1.5">
    <span className="text-sm font-medium">{label}</span>
    {children}
  </label>
);

const SkillForm = ({
  skill,
  readOnly,
  busy,
  onSave,
  onClose,
}: {
  skill: AgentSkill | null;
  readOnly: boolean;
  busy: boolean;
  onSave: (draft: SkillDraft) => void;
  onClose: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });

  const [draft, setDraft] = useState<SkillDraft>({
    name: skill?.name ?? '',
    description: skill?.description ?? '',
    instructions: skill?.instructions ?? '',
  });

  const ready = Boolean(draft.name && draft.description.trim() && draft.instructions.trim());

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (ready && !readOnly) onSave({ ...(skill ? { skillId: skill.id } : {}), ...draft });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Dialog.Header>
        <Dialog.Title>{skill ? skill.name : t('new-skill', 'New skill')}</Dialog.Title>
        <Dialog.Description className="sr-only">{t('skill', 'Skill')}</Dialog.Description>
      </Dialog.Header>
      <Field label={t('skill-name', 'Name')}>
        <Input
          readOnly={readOnly}
          maxLength={64}
          value={draft.name}
          placeholder="weekly-sales-summary"
          onChange={(event) => setDraft({ ...draft, name: slug(event.target.value) })}
        />
      </Field>
      <Field label={t('skill-when', 'When to use')}>
        <Input
          readOnly={readOnly}
          maxLength={200}
          value={draft.description}
          placeholder={t('skill-when-placeholder', 'Summarize weekly revenue and top deals')}
          onChange={(event) => setDraft({ ...draft, description: event.target.value })}
        />
      </Field>
      <Field label={t('skill-steps', 'Instructions')}>
        <Textarea
          readOnly={readOnly}
          rows={8}
          maxLength={12_000}
          value={draft.instructions}
          placeholder={t('skill-steps-placeholder', '1. Pull paid invoices…\n2. Group by owner…')}
          onChange={(event) => setDraft({ ...draft, instructions: event.target.value })}
        />
      </Field>
      <Dialog.Footer>
        <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
          {readOnly ? t('close', 'Close') : t('cancel', 'Cancel')}
        </Button>
        {!readOnly && (
          <Button type="submit" disabled={busy || !ready}>
            {busy && <Spinner size="sm" />}
            {t('save', 'Save')}
          </Button>
        )}
      </Dialog.Footer>
    </form>
  );
};

export const SkillDialog = ({
  open,
  skill,
  readOnly,
  busy,
  onSave,
  onClose,
}: {
  open: boolean;
  skill: AgentSkill | null;
  readOnly: boolean;
  busy: boolean;
  onSave: (draft: SkillDraft) => void;
  onClose: () => void;
}) => (
  <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
    <Dialog.Content className="max-w-lg">
      {open && (
        <SkillForm
          skill={skill}
          readOnly={readOnly}
          busy={busy}
          onSave={onSave}
          onClose={onClose}
        />
      )}
    </Dialog.Content>
  </Dialog>
);
