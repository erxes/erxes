import { skillSlug } from '@erxes/core-contract/skillNames';
import type { AgentSkill } from '@erxes/core-contract/agentMemory';
import { IconBook } from '@tabler/icons-react';
import { Dialog, Input, Label, Textarea } from 'erxes-ui';
import { type ReactNode, type SubmitEvent, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MindDialogFooter, MindDialogHeader } from './mindParts';
import type { SkillDraft } from './mindStores';

const STEPS_MAX = 12_000;

const Field = ({
  id,
  label,
  aside,
  children,
}: {
  id: string;
  label: string;
  aside?: ReactNode;
  children: ReactNode;
}) => (
  <div className="flex flex-col gap-1.5">
    <div className="flex min-h-5 items-center justify-between gap-2">
      <Label htmlFor={id}>{label}</Label>
      {aside}
    </div>
    {children}
  </div>
);

const NameField = ({
  title,
  readOnly,
  onChange,
}: {
  title: string;
  readOnly: boolean;
  onChange: (title: string) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });
  const id = useId();
  const name = skillSlug(title);
  const unnamed = !name && title.trim() !== '';
  const hintId = useId();

  return (
    <Field
      id={id}
      label={t('skill-name', 'Name')}
      aside={
        name &&
        name !== title.trim() && (
          <code className="truncate rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
            {name}
          </code>
        )
      }
    >
      <Input
        id={id}
        readOnly={readOnly}
        maxLength={90}
        value={title}
        aria-invalid={unnamed}
        aria-describedby={unnamed ? hintId : undefined}
        placeholder={t('skill-name-placeholder', 'Weekly sales summary')}
        onChange={(event) => onChange(event.target.value)}
      />
      {unnamed && (
        <p id={hintId} className="text-xs text-destructive">
          {t('skill-name-invalid', 'Use letters or numbers')}
        </p>
      )}
    </Field>
  );
};

const SkillForm = ({
  skill,
  tag,
  readOnly,
  busy,
  onSave,
  onClose,
}: {
  skill: AgentSkill | null;
  tag: string | undefined;
  readOnly: boolean;
  busy: boolean;
  onSave: (draft: SkillDraft) => void;
  onClose: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });
  const [title, setTitle] = useState(skill?.name ?? '');
  const [description, setDescription] = useState(skill?.description ?? '');
  const [instructions, setInstructions] = useState(skill?.instructions ?? '');
  const ids = { when: useId(), steps: useId() };
  const name = skillSlug(title);
  const ready = Boolean(name && description.trim() && instructions.trim());

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (ready && !readOnly) {
      onSave({ ...(skill ? { skillId: skill.id } : {}), name, description, instructions });
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col" noValidate>
      <MindDialogHeader
        icon={IconBook}
        title={skill ? skill.name : t('new-skill', 'New skill')}
        tag={tag}
      />
      <div className="flex flex-col gap-5 py-5">
        <NameField title={title} readOnly={readOnly} onChange={setTitle} />
        <Field id={ids.when} label={t('skill-when', 'When to use')}>
          <Input
            id={ids.when}
            readOnly={readOnly}
            maxLength={200}
            value={description}
            placeholder={t('skill-when-placeholder', 'Summarize weekly revenue and top deals')}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <Field
          id={ids.steps}
          label={t('skill-steps', 'Instructions')}
          aside={
            instructions.length > STEPS_MAX * 0.9 && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {instructions.length}/{STEPS_MAX}
              </span>
            )
          }
        >
          <Textarea
            id={ids.steps}
            readOnly={readOnly}
            rows={8}
            maxLength={STEPS_MAX}
            value={instructions}
            text="code"
            placeholder={t('skill-steps-placeholder', '1. Pull paid invoices…\n2. Group by owner…')}
            onChange={(event) => setInstructions(event.target.value)}
          />
        </Field>
      </div>
      <MindDialogFooter busy={busy} ready={ready} readOnly={readOnly} onClose={onClose} />
    </form>
  );
};

export const SkillDialog = ({
  open,
  skill,
  tag,
  readOnly,
  busy,
  onSave,
  onClose,
}: {
  open: boolean;
  skill: AgentSkill | null;
  tag: string | undefined;
  readOnly: boolean;
  busy: boolean;
  onSave: (draft: SkillDraft) => void;
  onClose: () => void;
}) => (
  <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
    <Dialog.Content className="max-w-xl">
      {open && (
        <SkillForm
          skill={skill}
          tag={tag}
          readOnly={readOnly}
          busy={busy}
          onSave={onSave}
          onClose={onClose}
        />
      )}
    </Dialog.Content>
  </Dialog>
);
