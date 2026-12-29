import type { AutomationTrigger } from '@erxes/core-contract';
import { Spinner, useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { zoneLabel } from '~/lib/timeZones';
import { useSession } from '~/modules/auth/session';
import { TriggerIcon } from '~/modules/automations/TemplatePicker';
import type { TeamAgent } from '~/modules/assistant/chatAgent';
import { useSaveWorkflow, workflowDefinition, workflowProblems } from './useSaveWorkflow';

interface QuickStart {
  key: string;
  name: string;
  when: string;
  trigger: AutomationTrigger;
}

const QUICK_STARTS: QuickStart[] = [
  {
    key: 'daily',
    name: 'Daily morning brief',
    when: 'Every day · 09:00',
    trigger: { kind: 'schedule', every: 'day', at: '09:00' },
  },
  {
    key: 'weekly',
    name: 'Weekly Monday check',
    when: 'Every Mon · 09:00',
    trigger: { kind: 'schedule', every: 'week', at: '09:00', weekdays: [1] },
  },
  {
    key: 'customer',
    name: 'On new customer',
    when: 'When customer created',
    trigger: { kind: 'event', event: 'core.customer.created' },
  },
];

/** Routines that start with one click: each is made, given to the AI employee and turned on. */
export const QuickStarts = ({ agent }: { agent: TeamAgent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents.workflows' });
  const { timezone } = useSession().organization;
  const zone = zoneLabel(timezone);
  const { toast } = useToast();
  const save = useSaveWorkflow();

  const start = (name: string, trigger: AutomationTrigger) =>
    save.mutate(
      // No goal of its own: it follows the employee's brief.
      { name, definition: workflowDefinition(trigger, agent.userId, ''), on: true },
      {
        onSuccess: () => toast({ title: t('turned-on', '{{name}} is on', { name }) }),
        onError: (error) =>
          toast({
            variant: 'destructive',
            title: t('turn-on-failed', 'Could not turn it on'),
            description: workflowProblems(error).join(' '),
          }),
      },
    );

  return (
    <ul
      className="grid gap-3 sm:grid-cols-3"
      aria-label={t('quick-starts', 'Start with one click')}
    >
      {QUICK_STARTS.map(({ key, name, when, trigger }) => {
        const label = t(`quick.${key}`, name);

        return (
          <li key={key}>
            <button
              type="button"
              disabled={save.isPending}
              onClick={() => start(label, trigger)}
              className="flex size-full flex-col items-start gap-4 rounded-xl border bg-background p-4 text-left shadow-xs transition-colors outline-none hover:border-primary/40 hover:bg-accent/40 focus-visible:shadow-focus disabled:opacity-60"
            >
              <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary-text">
                {save.isPending && save.variables.name === label ? (
                  <Spinner size="sm" />
                ) : (
                  <TriggerIcon kind={trigger.kind} className="size-5" />
                )}
              </span>
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-semibold">{label}</span>
                <span className="text-xs text-muted-foreground">
                  {trigger.kind === 'schedule'
                    ? `${t(`quick-when.${key}`, when)} · ${zone}`
                    : t(`quick-when.${key}`, when)}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
};
