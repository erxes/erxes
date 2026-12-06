import type { Automation, AutomationStep } from '@erxes/core-contract';
import { IconArrowDown } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { cn, ScrollArea } from 'erxes-ui';
import type { ComponentType, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { TriggerPanel } from './AutomationInspector';
import type { Catalog } from './automationQueries';
import { AiSettings, aiEmployeesQuery } from './builder/AiSettings';
import { replaceStep } from './builder/flowModel';
import { LOOK, useStepLook } from './builder/stepLook';
import type { useBuilder } from './builder/useBuilder';
import { TRIGGER_ICONS } from './TemplatePicker';
import type { AutomationMutations } from './useAutomationEditor';
import type { useFlowGuard } from './useFlowGuard';

type AiStep = Extract<AutomationStep, { type: 'ai' }>;

const Card = ({
  icon: Icon,
  tone,
  kind,
  title,
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  tone: string;
  kind: string;
  title: string;
  children: ReactNode;
}) => (
  <section className="rounded-xl border bg-background">
    <header className="flex items-center gap-3 border-b px-4 py-3">
      <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', tone)}>
        <Icon className="size-4.5" />
      </span>
      <span className="min-w-0">
        <span className="block text-xs text-muted-foreground">{kind}</span>
        <span className="block truncate text-sm font-medium">{title}</span>
      </span>
    </header>
    <div className="space-y-5 p-4">{children}</div>
  </section>
);

const AiCard = ({
  step,
  built,
  disabled,
  onChange,
}: {
  step: AiStep;
  built: ReturnType<typeof useBuilder>;
  disabled: boolean;
  onChange: (step: AutomationStep) => void;
}) => {
  const { t } = useTranslation('automations');
  const look = useStepLook(step, built.actions);
  const employees = useQuery(aiEmployeesQuery());
  const employeeName = employees.data?.data.find((item) => item.id === step.agentId)?.fullName;

  const title =
    step.label ||
    (step.goal.trim()
      ? look.title
      : (employeeName ?? t('choose-ai-employee', 'Choose an AI employee')));

  return (
    <Card
      icon={look.icon}
      tone={look.tone}
      kind={t('ai-employee-does', 'AI employee does')}
      title={title}
    >
      <AiSettings step={step} subject={built.subject} disabled={disabled} onChange={onChange} />
    </Card>
  );
};

export const AiWorkflowBuild = ({
  automation,
  catalog,
  draft,
  mutations,
  built,
  editable,
  triggerTitle,
}: {
  automation: Automation;
  catalog: Catalog;
  draft: ReturnType<typeof useFlowGuard>;
  mutations: AutomationMutations;
  built: ReturnType<typeof useBuilder>;
  editable: boolean;
  triggerTitle: string;
}) => {
  const { t } = useTranslation('automations');
  const { definition } = draft;
  const step = definition.steps.find((item): item is AiStep => item.type === 'ai');

  return (
    <ScrollArea className="flex-1">
      <div className="mx-auto max-w-2xl space-y-2 p-6">
        <Card
          icon={TRIGGER_ICONS[definition.trigger.kind]}
          tone={LOOK.trigger.tone}
          kind={t('trigger-kind', 'When')}
          title={triggerTitle}
        >
          <TriggerPanel
            automation={automation}
            draft={draft}
            mutations={mutations}
            editable={editable}
            catalog={catalog}
          />
        </Card>
        <IconArrowDown className="mx-auto size-5 text-muted-foreground" aria-hidden />
        {step && (
          <AiCard
            step={step}
            built={built}
            disabled={!editable}
            onChange={(next) => draft.setSteps(replaceStep(definition.steps, next))}
          />
        )}
      </div>
    </ScrollArea>
  );
};
