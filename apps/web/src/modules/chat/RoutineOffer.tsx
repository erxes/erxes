import { AI_GOAL_MAX, type AutomationTrigger, type ChatMessage } from '@erxes/core-contract';
import { IconCalendarRepeat } from '@tabler/icons-react';
import { hashKey } from '@tanstack/react-query';
import { Button, Spinner, useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { QueryFailed } from '~/components/QueryState';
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

/**
 * What the member asked first, once the employee answered and nothing else was asked. Empty for one
 * longer than a workflow's task may be, or with files or parts of pages, which a workflow can't take.
 */
export const firstJobOf = ([first, ...rest]: ChatMessage[], employeeId: string) =>
  first &&
  first.userId !== employeeId &&
  first.body.trim().length <= AI_GOAL_MAX &&
  !first.fileIds.length &&
  !first.sections.length &&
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
  const own = workflows.data?.filter((workflow) => aiStepOf(workflow)?.agentId === agent.userId);
  const same = own?.filter((workflow) => aiStepOf(workflow)?.goal === job);
  const isOn = same?.some(({ status }) => status === 'active');

  const offer = {
    name: job.split('\n', 1).join('').slice(0, NAME_MAX).trim(),
    definition: workflowDefinition(WEEKDAYS_AT_NINE, agent.userId, job),
  };

  /** It was made but could not be turned on: the next try goes on with it. */
  const draft = same?.find(
    ({ status, name, definition }) =>
      status === 'draft' && hashKey([{ name, definition }]) === hashKey([offer]),
  );

  const save = useSaveWorkflow(draft);

  if (!manages || workflows.isPending || (own?.length && !isOn && !draft)) return null;

  const turnOn = () =>
    save.mutate(
      { ...offer, on: true },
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
      <QueryFailed
        error={workflows.error}
        retry={workflows.refetch}
        className="mt-3 flex-row py-0 pr-5 pl-17"
      />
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
