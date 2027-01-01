import type { AutomationTrigger, ChatMessage } from '@erxes/core-contract';
import { messageOf } from '@erxes/core-contract/client';
import { IconCalendarRepeat } from '@tabler/icons-react';
import { Button, Spinner, useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { zoneLabel } from '~/lib/timeZones';
import type { TeamAgent } from '~/modules/assistant/chatAgent';
import { useCan, useSession } from '~/modules/auth/session';
import { aiStepOf, useAiWorkflows } from '~/modules/automations/aiWorkflows';
import {
  useSaveWorkflow,
  workflowDefinition,
  workflowProblems,
} from '~/modules/settings/agents/useSaveWorkflow';

const WEEKDAYS_AT_NINE: AutomationTrigger = {
  kind: 'schedule',
  every: 'week',
  at: '09:00',
  weekdays: [1, 2, 3, 4, 5],
};

const NAME_MAX = 120;

/** What the member asked first, once the employee answered and nothing else was asked. */
export const firstJobOf = ([first, ...rest]: ChatMessage[], employeeId: string) =>
  first &&
  first.userId !== employeeId &&
  rest.some(({ answerId }) => answerId) &&
  rest.every(({ userId }) => userId === employeeId)
    ? first.body.trim()
    : '';

/** Under an AI employee's first answer: one click has it do that job every weekday. */
export const RoutineOffer = ({ agent, job }: { agent: TeamAgent; job: string }) => {
  const { t } = useTranslation('chat');
  const { toast } = useToast();
  const manages = useCan()('automations.manage');
  const { timezone } = useSession().organization;
  const workflows = useAiWorkflows();
  const save = useSaveWorkflow();
  const own = workflows.data?.filter((workflow) => aiStepOf(workflow)?.agentId === agent.userId);
  const isOn = own?.some((row) => row.status === 'active' && aiStepOf(row)?.goal === job);

  if (!manages || workflows.isPending || (own?.length && !isOn)) return null;

  const turnOn = () =>
    save.mutate(
      {
        name: job.split('\n', 1).join('').slice(0, NAME_MAX),
        definition: workflowDefinition(WEEKDAYS_AT_NINE, agent.userId, job),
        on: true,
      },
      {
        onError: (error) =>
          toast({
            variant: 'destructive',
            title: t('routine-failed', 'Could not put it on a schedule'),
            description: workflowProblems(error).join(' '),
          }),
      },
    );

  if (workflows.isError)
    return (
      <p role="alert" className="mt-3 pr-5 pl-17 text-sm text-destructive-text">
        {messageOf(workflows.error)}
      </p>
    );

  return (
    <div className="mt-3 pr-5 pl-17 action-enter">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3">
        <IconCalendarRepeat aria-hidden className="size-5 shrink-0 text-primary-text" />
        <p className="min-w-40 flex-1 text-sm">
          <span className="font-medium">
            {isOn
              ? t('routine-on', '{{name}} now does this by itself', { name: agent.name })
              : t('routine-offer', 'Do this every weekday at 9:00?')}
          </span>{' '}
          {!isOn && <span className="text-muted-foreground">{zoneLabel(timezone)}</span>}
        </p>
        {isOn ? (
          <Button
            variant="outline"
            size="sm"
            render={<Link to={paths.aiTeam.tab(agent.id, 'workflows')} />}
          >
            {t('routine-change', 'Change when')}
          </Button>
        ) : (
          <Button size="sm" disabled={save.isPending} onClick={turnOn}>
            {save.isPending && <Spinner size="sm" />}
            {t('routine-start', 'Yes, every weekday')}
          </Button>
        )}
      </div>
    </div>
  );
};
