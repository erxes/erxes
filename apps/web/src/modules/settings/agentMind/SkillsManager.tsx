import type { AgentSkill, SkillSummary } from '@erxes/core-contract/agentMemory';
import { IconBook, IconEye, IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import { Badge, Button, Empty, useConfirm } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SkillScope, SkillsStore } from './mindStores';
import { SkillDialog } from './SkillDialog';

interface Editing {
  skill: AgentSkill | null;
  scope: SkillScope;
  readOnly: boolean;
}

const Section = ({
  title,
  count,
  action,
  children,
}: {
  title: string;
  count: number;
  action?: ReactNode;
  children: ReactNode;
}) => (
  <section className="flex flex-col gap-2">
    <div className="flex min-h-8 items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        {title}
        {count > 0 && <Badge variant="muted">{count}</Badge>}
      </h3>
      {action}
    </div>
    {children}
  </section>
);

const SkillCard = ({
  skill,
  editable,
  busy,
  onOpen,
  onRemove,
}: {
  skill: AgentSkill;
  editable: boolean;
  busy: boolean;
  onOpen: () => void;
  onRemove: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });

  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <IconBook className="size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-1.5">
          <code className="truncate text-sm font-medium">{skill.name}</code>
          <Badge variant={skill.author === 'agent' ? 'info' : 'secondary'} size="sm">
            {skill.author === 'agent' ? t('auto', 'Auto') : t('manual', 'Manual')}
          </Badge>
        </span>
        <span className="truncate text-xs text-muted-foreground">{skill.description}</span>
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label={editable ? t('edit', 'Edit') : t('view', 'View')}
        onClick={onOpen}
      >
        {editable ? <IconPencil /> : <IconEye />}
      </Button>
      {editable && (
        <Button
          variant="ghost"
          size="icon"
          disabled={busy}
          aria-label={t('delete', 'Delete')}
          onClick={onRemove}
        >
          <IconTrash />
        </Button>
      )}
    </li>
  );
};

const FixedSkills = ({ skills }: { skills: SkillSummary[] }) => (
  <ul className="grid gap-2 sm:grid-cols-2">
    {skills.map((skill) => (
      <li key={skill.name} className="flex min-w-0 flex-col rounded-lg border px-3 py-2">
        <code className="truncate text-xs font-medium">{skill.name}</code>
        <span className="line-clamp-2 text-xs text-muted-foreground">{skill.description}</span>
      </li>
    ))}
  </ul>
);

const NoSkills = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });

  return (
    <Empty variant="outline" size="sm">
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconBook />
        </Empty.Media>
        <Empty.Title>{t('skills-empty', 'No skills yet')}</Empty.Title>
      </Empty.Header>
    </Empty>
  );
};

const SkillCards = ({
  skills,
  editable,
  busy,
  onOpen,
  onRemove,
}: {
  skills: AgentSkill[];
  editable: boolean;
  busy: boolean;
  onOpen: (skill: AgentSkill) => void;
  onRemove: (skill: AgentSkill) => void;
}) => (
  <ul className="divide-y rounded-lg border">
    {skills.map((skill) => (
      <SkillCard
        key={skill.id}
        skill={skill}
        editable={editable}
        busy={busy}
        onOpen={() => onOpen(skill)}
        onRemove={() => onRemove(skill)}
      />
    ))}
  </ul>
);

export const SkillsManager = ({ store, ownTitle }: { store: SkillsStore; ownTitle: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });
  const { confirm } = useConfirm();
  const [editing, setEditing] = useState<Editing | null>(null);
  const own = store.own ?? [];

  const remove = (skill: AgentSkill) =>
    void confirm({
      message: t('skill-remove-confirm', 'Delete {{name}}?', { name: skill.name }),
      options: { okLabel: t('delete', 'Delete'), variants: { ok: 'destructive' } },
    }).then(() => store.remove(skill.id));

  const add = (scope: SkillScope) => (
    <Button
      size="sm"
      variant="outline"
      onClick={() => setEditing({ skill: null, scope, readOnly: false })}
    >
      <IconPlus />
      {t('new-skill', 'New skill')}
    </Button>
  );

  return (
    <div className="flex flex-col gap-6">
      <Section title={ownTitle} count={own.length} action={add('member')}>
        {own.length ? (
          <SkillCards
            skills={own}
            editable
            busy={store.busy}
            onOpen={(skill) => setEditing({ skill, scope: 'member', readOnly: false })}
            onRemove={remove}
          />
        ) : (
          <NoSkills />
        )}
      </Section>
      {(store.org.length > 0 || store.canManageOrg) && (
        <Section
          title={t('workspace-skills', 'Workspace skills')}
          count={store.org.length}
          action={store.canManageOrg ? add('org') : undefined}
        >
          {store.org.length ? (
            <SkillCards
              skills={store.org}
              editable={store.canManageOrg}
              busy={store.busy}
              onOpen={(skill) => setEditing({ skill, scope: 'org', readOnly: !store.canManageOrg })}
              onRemove={remove}
            />
          ) : (
            <NoSkills />
          )}
        </Section>
      )}
      {store.fixed.length > 0 && (
        <Section title={t('fixed-skills', 'Built-in & plugin skills')} count={store.fixed.length}>
          <FixedSkills skills={store.fixed} />
        </Section>
      )}
      <SkillDialog
        open={editing !== null}
        skill={editing?.skill ?? null}
        readOnly={editing?.readOnly ?? false}
        busy={store.busy}
        onClose={() => setEditing(null)}
        onSave={(draft) => store.save(draft, editing?.scope ?? 'member', () => setEditing(null))}
      />
    </div>
  );
};
