import type { AgentSkill } from '@erxes/core-contract/agentMemory';
import { IconBook, IconPlus } from '@tabler/icons-react';
import { Badge, Button, Empty, useConfirm } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthorBadge, MindCard, MindIcon, RowActions } from './mindParts';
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

const shownName = (name: string) => {
  const words = name.replaceAll('-', ' ');

  return words.charAt(0).toUpperCase() + words.slice(1);
};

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
}) => (
  <MindCard>
    <MindIcon icon={IconBook} />
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate text-sm font-medium">{shownName(skill.name)}</span>
        <AuthorBadge auto={skill.author === 'agent'} />
      </span>
      <span className="truncate text-xs text-muted-foreground">{skill.description}</span>
    </div>
    <RowActions editable={editable} busy={busy} onOpen={onOpen} onRemove={onRemove} />
  </MindCard>
);

const NoSkills = ({ action }: { action: ReactNode }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });

  return (
    <Empty variant="outline" size="sm">
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconBook />
        </Empty.Media>
        <Empty.Title>{t('skills-empty', 'No skills yet')}</Empty.Title>
      </Empty.Header>
      {action && <Empty.Content>{action}</Empty.Content>}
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
  <ul className="flex flex-col gap-2">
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

const useTag = (editing: Editing | null) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });

  if (editing?.readOnly) return t('read-only', 'Read only');

  return editing?.scope === 'org' ? t('workspace', 'Workspace') : undefined;
};

export const SkillsManager = ({ store, ownTitle }: { store: SkillsStore; ownTitle: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });
  const { confirm } = useConfirm();
  const [editing, setEditing] = useState<Editing | null>(null);
  const tag = useTag(editing);
  const own = store.own ?? [];

  const remove = (skill: AgentSkill) =>
    void confirm({
      message: t('skill-remove-confirm', 'Delete {{name}}?', { name: skill.name }),
      options: { okLabel: t('delete', 'Delete'), variants: { ok: 'destructive' } },
    }).then(() => store.remove(skill.id));

  const add = (scope: SkillScope, variant: 'outline' | 'default' = 'outline') => (
    <Button
      size="sm"
      variant={variant}
      onClick={() => setEditing({ skill: null, scope, readOnly: false })}
    >
      <IconPlus />
      {t('new-skill', 'New skill')}
    </Button>
  );

  return (
    <div className="flex flex-col gap-6">
      <Section title={ownTitle} count={own.length} action={own.length > 0 && add('member')}>
        {own.length ? (
          <SkillCards
            skills={own}
            editable
            busy={store.busy}
            onOpen={(skill) => setEditing({ skill, scope: 'member', readOnly: false })}
            onRemove={remove}
          />
        ) : (
          <NoSkills action={add('member', 'default')} />
        )}
      </Section>
      {(store.org.length > 0 || store.canManageOrg) && (
        <Section
          title={t('workspace-skills', 'Workspace skills')}
          count={store.org.length}
          action={store.canManageOrg && store.org.length > 0 && add('org')}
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
            <NoSkills action={store.canManageOrg && add('org', 'default')} />
          )}
        </Section>
      )}
      <SkillDialog
        open={editing !== null}
        skill={editing?.skill ?? null}
        tag={tag}
        readOnly={editing?.readOnly ?? false}
        busy={store.busy}
        onClose={() => setEditing(null)}
        onSave={(draft) => store.save(draft, editing?.scope ?? 'member', () => setEditing(null))}
      />
    </div>
  );
};
