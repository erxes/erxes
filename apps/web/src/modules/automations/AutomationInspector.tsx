import type { ActionInfo, Automation, AutomationStep } from '@erxes/core-contract';
import { IconFlask, IconMaximize, IconMinimize, IconX } from '@tabler/icons-react';
import { Button, cn, IconTip } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Catalog } from './automationQueries';
import { DataPanel } from './builder/DataPanel';
import { DataTargetContext, dataTargets } from './builder/dataTarget';
import { findStep, replaceStep } from './builder/flowModel';
import { LOOK, type NodeIcon, useStepLook } from './builder/stepLook';
import { TriggerEditor } from './builder/TriggerEditor';
import type { useBuilder } from './builder/useBuilder';
import { type Selection, StepHeader, StepInspector } from './StepInspector';
import { TestPanel } from './TestPanel';
import { TRIGGER_ICONS } from './TemplatePicker';
import type { AutomationMutations } from './useAutomationEditor';
import type { useFlowGuard } from './useFlowGuard';

export interface InspectorProps {
  automation: Automation;
  draft: ReturnType<typeof useFlowGuard>;
  mutations: AutomationMutations;
  catalog: Catalog;
  built: ReturnType<typeof useBuilder>;
  editable: boolean;
  selected: Selection;
  onSelect: (selection: Selection | null) => void;
  /** The trigger in words, as its card shows it. */
  trigger: { title: string };
}

export const TriggerPanel = (
  props: Pick<InspectorProps, 'automation' | 'draft' | 'mutations' | 'editable' | 'catalog'>,
) => {
  const { automation, draft, mutations, editable } = props;
  const { definition } = draft;

  return (
    <TriggerEditor
      trigger={definition.trigger}
      events={props.catalog.triggers}
      apps={props.catalog.apps}
      hook={{
        url: automation.hookUrl,
        on: automation.status === 'active',
        sample: automation.hookSample,
      }}
      disabled={!editable}
      onChange={(trigger) => draft.setDefinition({ ...definition, trigger })}
      onStartNow={
        automation.status === 'active' && editable
          ? () => mutations.start.mutate({ id: automation.id })
          : undefined
      }
    />
  );
};

/** The top of the panel: what is open, as its card on the canvas shows it. */
const PanelHeader = ({
  icon: Icon,
  tone,
  title,
  kind,
  expanded,
  onToggleExpand,
  onClose,
  children,
}: {
  icon: NodeIcon;
  tone: string;
  title: string;
  kind: string;
  expanded: boolean;
  onToggleExpand: () => void;
  onClose: () => void;
  children?: ReactNode;
}) => {
  const { t } = useTranslation('automations');

  const expandLabel = expanded
    ? t('collapse-panel', 'Collapse panel')
    : t('expand-panel', 'Expand panel');

  return (
    <div className="flex shrink-0 items-center gap-3 border-b px-4 py-3">
      <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', tone)}>
        <Icon className="size-4.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{title}</span>
        <span className="block truncate text-xs text-muted-foreground">{kind}</span>
      </span>
      {children}
      <IconTip label={expandLabel}>
        <Button
          variant="ghost"
          size="icon"
          className="size-6 max-md:hidden"
          aria-label={expandLabel}
          aria-expanded={expanded}
          onClick={onToggleExpand}
        >
          {expanded ? <IconMinimize className="size-4" /> : <IconMaximize className="size-4" />}
        </Button>
      </IconTip>
      <Button
        variant="ghost"
        size="icon"
        className="size-6"
        aria-label={t('close', 'Close')}
        onClick={onClose}
      >
        <IconX className="size-4" />
      </Button>
    </div>
  );
};

const StepPanelHeader = ({
  step,
  actions,
  expanded,
  onToggleExpand,
  onClose,
  children,
}: {
  step: AutomationStep;
  actions: ActionInfo[];
  expanded: boolean;
  onToggleExpand: () => void;
  onClose: () => void;
  children: ReactNode;
}) => {
  const look = useStepLook(step, actions);

  return (
    <PanelHeader
      icon={look.icon}
      tone={look.tone}
      title={look.title || look.kind}
      kind={look.kind}
      expanded={expanded}
      onToggleExpand={onToggleExpand}
      onClose={onClose}
    >
      {children}
    </PanelHeader>
  );
};

const InspectorHeader = ({
  props,
  step,
  expanded,
  onToggleExpand,
  onClose,
}: {
  props: InspectorProps;
  step: AutomationStep | null;
  expanded: boolean;
  onToggleExpand: () => void;
  onClose: () => void;
}) => {
  const { t } = useTranslation('automations');
  const { draft, selected, onSelect, editable, automation, built, trigger } = props;
  const { definition } = draft;

  if (selected === 'trigger') {
    return (
      <PanelHeader
        tone={LOOK.trigger.tone}
        icon={TRIGGER_ICONS[definition.trigger.kind]}
        title={trigger.title}
        kind={t('trigger-kind', 'When')}
        expanded={expanded}
        onToggleExpand={onToggleExpand}
        onClose={onClose}
      />
    );
  }

  if (selected === 'test') {
    return (
      <PanelHeader
        icon={IconFlask}
        tone="bg-muted text-muted-foreground"
        title={t('test', 'Test')}
        kind={automation.name}
        expanded={expanded}
        onToggleExpand={onToggleExpand}
        onClose={onClose}
      />
    );
  }

  if (!step) return null;

  return (
    <StepPanelHeader
      step={step}
      actions={built.actions}
      expanded={expanded}
      onToggleExpand={onToggleExpand}
      onClose={onClose}
    >
      <StepHeader
        step={step}
        steps={definition.steps}
        disabled={!editable}
        problems={built.problems.get(step.id)?.length ?? 0}
        onSteps={draft.setSteps}
        onSelect={onSelect}
      />
    </StepPanelHeader>
  );
};

export const AutomationInspector = (props: InspectorProps) => {
  const { draft, selected, onSelect, editable, automation, built } = props;
  const onClose = () => onSelect(null);
  const { definition } = draft;
  const [targets] = useState(dataTargets);
  const [expanded, setExpanded] = useState(false);
  const onToggleExpand = () => setExpanded((current) => !current);

  const step =
    selected !== 'trigger' && selected !== 'test' ? findStep(definition.steps, selected) : null;

  return (
    <DataTargetContext.Provider value={targets}>
      <div
        className={cn(
          'flex min-h-0 min-w-0 shrink-0',
          // On a phone the step covers the flow, with the data to insert under it.
          'max-md:absolute max-md:inset-0 max-md:z-20 max-md:flex-col-reverse max-md:bg-background',
          expanded && 'absolute inset-0 z-20 bg-background',
        )}
      >
        {(step?.type === 'action' || step?.type === 'decide') && editable && (
          <DataPanel key={step.id} step={step} subject={built.subject} />
        )}
        <aside
          className={cn(
            'flex min-w-0 flex-col border-l bg-background max-md:min-h-0 max-md:w-full max-md:flex-1 max-md:border-l-0',
            expanded ? 'flex-1' : 'w-136 shrink-0',
          )}
        >
          <InspectorHeader
            props={props}
            step={step}
            expanded={expanded}
            onToggleExpand={onToggleExpand}
            onClose={onClose}
          />
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="min-w-0 space-y-5 p-4">
              {selected === 'trigger' && <TriggerPanel {...props} />}
              {selected === 'test' && (
                <TestPanel
                  automation={automation}
                  definition={definition}
                  subject={built.hasSubject ? built.subject : null}
                  dirty={draft.dirty}
                />
              )}
              {step && (
                <StepInspector
                  step={step}
                  actions={built.actions}
                  subject={built.subject}
                  disabled={!editable}
                  problems={built.problems.get(step.id) ?? []}
                  onChange={(next) => draft.setSteps(replaceStep(definition.steps, next))}
                />
              )}
            </div>
          </div>
        </aside>
      </div>
    </DataTargetContext.Provider>
  );
};
