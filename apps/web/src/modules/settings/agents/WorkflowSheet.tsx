import type { Automation, AutomationTrigger } from '@erxes/core-contract';
import { isAppEvent } from '@erxes/core-contract/values';
import { IconBolt, IconClock, IconPlayerPlay } from '@tabler/icons-react';
import { Button, Input, Label, Sheet, Spinner, Textarea, ToggleGroup, useToast } from 'erxes-ui';
import { type SyntheticEvent, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TeamAgent } from '~/modules/assistant/chatAgent';
import { aiStepOf } from '~/modules/automations/aiWorkflows';
import type { Catalog } from '~/modules/automations/automationQueries';
import { CatalogPicker } from '~/modules/automations/builder/CatalogPicker';
import { ScheduleTriggerSettings } from '~/modules/automations/builder/ScheduleTriggerSettings';
import { useSaveWorkflow, workflowDefinition, workflowProblems } from './useSaveWorkflow';

const NAME_MAX = 120;

const useWorkflowsText = () => useTranslation('settings', { keyPrefix: 'agents.workflows' }).t;

/** The ways to start one here; the full editor has the rest (a date, a webhook, an app). */
const STARTS = [
  {
    kind: 'schedule',
    label: 'Schedule',
    icon: IconClock,
    trigger: { kind: 'schedule', every: 'day', at: '09:00' },
  },
  {
    kind: 'event',
    label: 'Event',
    icon: IconBolt,
    trigger: { kind: 'event', event: 'core.customer.created' },
  },
  { kind: 'manual', label: 'Manual', icon: IconPlayerPlay, trigger: { kind: 'manual' } },
] as const satisfies {
  kind: AutomationTrigger['kind'];
  label: string;
  icon: typeof IconClock;
  trigger: AutomationTrigger;
}[];

const CADENCES = {
  minute: 'Every few minutes',
  hour: 'Hourly',
  day: 'Daily',
  week: 'Weekly',
  month: 'Monthly',
} as const;

/** What a workflow left without a name is called: "Sara · Daily". */
const useDefaultName = (
  agentName: string,
  trigger: AutomationTrigger,
  events: Catalog['triggers'],
) => {
  const t = useWorkflowsText();

  const about = () => {
    if (trigger.kind === 'schedule') return t(`cadence.${trigger.every}`, CADENCES[trigger.every]);

    if (trigger.kind === 'event')
      return events.find(({ type }) => type === trigger.event)?.label ?? t('start.event', 'Event');

    return t('cadence.manual', 'On demand');
  };

  return `${agentName} · ${about()}`.slice(0, NAME_MAX);
};

const StartPicker = ({
  trigger,
  original,
  onChange,
}: {
  trigger: AutomationTrigger;
  original: AutomationTrigger | undefined;
  onChange: (trigger: AutomationTrigger) => void;
}) => {
  const t = useWorkflowsText();

  return (
    <ToggleGroup
      variant="outline"
      size="lg"
      className="w-full"
      aria-label={t('when', 'When')}
      value={[trigger.kind]}
      onValueChange={([next]) => {
        const picked = STARTS.find(({ kind }) => kind === next);

        // Back to the kind it was saved with: its own settings, not a new start.
        if (picked) onChange(original?.kind === picked.kind ? original : picked.trigger);
      }}
    >
      {STARTS.map(({ kind, label, icon: StartIcon }) => (
        <ToggleGroup.Item key={kind} value={kind} className="min-w-0 flex-1">
          <StartIcon aria-hidden />
          <span className="truncate">{t(`start.${kind}`, label)}</span>
        </ToggleGroup.Item>
      ))}
    </ToggleGroup>
  );
};

const When = ({
  trigger,
  original,
  events,
  onChange,
}: {
  trigger: AutomationTrigger;
  original: AutomationTrigger | undefined;
  events: Catalog['triggers'];
  onChange: (trigger: AutomationTrigger) => void;
}) => {
  const t = useWorkflowsText();

  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-1.5 text-sm font-medium">{t('when', 'When')}</legend>
      <StartPicker trigger={trigger} original={original} onChange={onChange} />
      {trigger.kind === 'schedule' && (
        <ScheduleTriggerSettings trigger={trigger} onChange={onChange} />
      )}
      {trigger.kind === 'event' && (
        <CatalogPicker
          kind="event"
          items={events}
          value={trigger.event}
          // Conditions read the event they were written for.
          onChange={(event) =>
            onChange(event === trigger.event ? trigger : { kind: 'event', event })
          }
        />
      )}
    </fieldset>
  );
};

const Problems = ({ error }: { error: Error }) => (
  <ul
    role="alert"
    className="space-y-1 rounded-lg bg-destructive/10 p-3 text-sm text-destructive-text"
  >
    {workflowProblems(error).map((problem) => (
      <li key={problem}>{problem}</li>
    ))}
  </ul>
);

interface FormProps {
  agent: TeamAgent;
  /** The workflow to change; null makes a new one. */
  workflow: Automation | null;
  events: Catalog['triggers'];
  onDone: () => void;
}

const useWorkflowForm = ({ agent, workflow, events, onDone }: FormProps) => {
  const t = useWorkflowsText();
  const { toast } = useToast();
  const save = useSaveWorkflow(workflow);
  const step = workflow ? aiStepOf(workflow) : undefined;
  const [name, setName] = useState(workflow?.name ?? '');
  const [goal, setGoal] = useState(step?.goal ?? '');

  const [trigger, setTrigger] = useState<AutomationTrigger>(
    workflow?.definition.trigger ?? STARTS[0].trigger,
  );

  const defaultName = useDefaultName(agent.name, trigger, events);

  const submit = (on: boolean) => {
    const title = name.trim() || defaultName;

    const definition =
      workflow && step
        ? { ...workflow.definition, trigger, steps: [{ ...step, goal: goal.trim() }] }
        : workflowDefinition(trigger, agent.userId, goal.trim());

    save.mutate(
      { name: title, definition, on },
      {
        onSuccess: (saved) => {
          toast({
            title:
              saved.status === 'active'
                ? t('turned-on', '{{name}} is on', { name: title })
                : t('saved', 'Saved'),
          });
          onDone();
        },
      },
    );
  };

  return { name, setName, goal, setGoal, trigger, setTrigger, defaultName, save, submit };
};

const WorkflowForm = (props: FormProps) => {
  const { agent, workflow, events } = props;
  const t = useWorkflowsText();
  const id = useId();
  const form = useWorkflowForm(props);
  const { save, submit } = form;
  const active = workflow?.status === 'active';

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event: SyntheticEvent) => {
        event.preventDefault();
        submit(true);
      }}
    >
      <Sheet.Content>
        <div className="flex flex-col gap-6">
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-name`}>{t('name', 'Name')}</Label>
            <Input
              id={`${id}-name`}
              value={form.name}
              maxLength={NAME_MAX}
              placeholder={form.defaultName}
              onChange={(event) => form.setName(event.target.value)}
            />
          </div>
          <When
            trigger={form.trigger}
            original={workflow?.definition.trigger}
            events={events.filter(({ type }) => !isAppEvent(type))}
            onChange={form.setTrigger}
          />
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-goal`}>{t('task', 'Task')}</Label>
            <Textarea
              id={`${id}-goal`}
              rows={4}
              value={form.goal}
              placeholder={t(
                'task-placeholder',
                "Optional: specific instructions for this routine, or leave blank to use {{name}}'s brief.",
                { name: agent.name },
              )}
              onChange={(event) => form.setGoal(event.target.value)}
            />
          </div>
          {save.error && <Problems error={save.error} />}
        </div>
      </Sheet.Content>
      <Sheet.Footer className="justify-end">
        {!active && (
          <Button
            type="button"
            variant="outline"
            disabled={save.isPending}
            onClick={() => submit(false)}
          >
            {workflow ? t('save', 'Save') : t('save-draft', 'Save as draft')}
          </Button>
        )}
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <Spinner size="sm" />}
          {active ? t('save', 'Save') : t('save-on', 'Save & turn on')}
        </Button>
      </Sheet.Footer>
    </form>
  );
};

/** Makes or changes one of an AI employee's workflows beside its page. */
export const WorkflowSheet = ({
  open,
  onOpenChange,
  ...form
}: Omit<FormProps, 'onDone'> & { open: boolean; onOpenChange: (open: boolean) => void }) => {
  const t = useWorkflowsText();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <Sheet.View size="lg">
        <Sheet.Header>
          <Sheet.Title>
            {form.workflow ? t('edit-title', 'Edit workflow') : t('new', 'New workflow')}
          </Sheet.Title>
          <Sheet.Close />
        </Sheet.Header>
        <WorkflowForm {...form} onDone={() => onOpenChange(false)} />
      </Sheet.View>
    </Sheet>
  );
};
