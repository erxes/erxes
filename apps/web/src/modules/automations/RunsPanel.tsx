import { Listening } from '~/components/Listening';
import { paths } from '~/lib/paths';
import type { AutomationRun, RunStep } from '@erxes/core-contract';
import { IconMessage, IconPlayerStop, IconRefresh } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  cn,
  Collapsible,
  Empty,
  RelativeDateDisplay,
  ScrollArea,
  useToast,
  useFormat,
} from 'erxes-ui';
import { useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { QueryState } from '~/components/QueryState';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { useCan } from '~/modules/auth/session';
import { catalogQuery, runQuery, runsQuery } from './automationQueries';
import { BuilderContext } from './builder/BuilderContext';
import { findStep } from './builder/flowModel';
import { JsonView } from './builder/JsonView';
import { useStepText } from './builder/useStepText';

const STATUS_VARIANT = {
  running: 'info',
  waiting: 'warning',
  succeeded: 'success',
  failed: 'destructive',
  cancelled: 'secondary',
} as const;

const STEP_VARIANT = { succeeded: 'success', failed: 'destructive' } as const;

const useStartedBy = () => {
  const { t } = useTranslation('automations');
  const triggers = useQuery(catalogQuery()).data?.triggers ?? [];

  return (run: AutomationRun) => {
    if (run.eventId.startsWith('run:')) return t('started-by.automation', 'Another automation');

    switch (run.eventType) {
      case 'webhook':
        return t('started-by.webhook', 'Webhook call');
      case 'manual':
        return t('started-by.manual', 'Started by hand');
      case 'schedule':
        return t('started-by.schedule', 'Schedule');
      case 'date':
        return t('started-by.date', 'Date');
      default:
        return triggers.find((item) => item.type === run.eventType)?.label ?? run.eventType;
    }
  };
};

const When = ({ value }: { value: string }) => (
  <RelativeDateDisplay value={value} render={<span />}>
    <RelativeDateDisplay.Value value={value} />
  </RelativeDateDisplay>
);

const AiOutput = z.object({ link: z.string().startsWith('/assistant') });

const StepEntry = ({ step }: { step: RunStep }) => {
  const { t } = useTranslation('automations');
  const { steps } = useContext(BuilderContext);

  const title =
    useStepText(findStep(steps, step.stepId))?.title ?? t(`step-type.${step.type}`, step.type);

  const chat = step.type === 'ai' ? AiOutput.safeParse(step.output).data?.link : undefined;

  return (
    <li className="rounded-md border p-2 text-sm">
      <div className="flex items-center gap-2">
        <Badge
          variant={
            step.status === 'succeeded' || step.status === 'failed'
              ? STEP_VARIANT[step.status]
              : 'secondary'
          }
        >
          {t(`status.${step.status}`, step.status)}
        </Badge>
        <span className="min-w-0 truncate font-medium">{title}</span>
        {step.attempt > 1 && (
          <span className="text-xs text-muted-foreground">
            · {t('attempt', 'attempt {{n}}', { n: step.attempt })}
          </span>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          <When value={step.finishedAt} />
        </span>
        {chat && (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link to={chat} />}>
            <IconMessage />
            {t('open-chat', 'Open chat')}
          </Button>
        )}
      </div>
      {step.error && <p className="mt-1 font-mono text-xs text-destructive-text">{step.error}</p>}
      {(step.input !== null || step.output !== null) && (
        <Collapsible className="mt-1">
          <Collapsible.Trigger
            render={<Button variant="ghost" size="sm" tone="muted" className="-ml-2" />}
          >
            <Collapsible.TriggerIcon className="size-3" />
            {t('details', 'Input and output')}
          </Collapsible.Trigger>
          <Collapsible.Panel>
            <JsonView value={{ input: step.input, output: step.output }} />
          </Collapsible.Panel>
        </Collapsible>
      )}
    </li>
  );
};

/** Continue a failed run, or cancel one in progress. */
const RunActions = ({ run }: { run: AutomationRun }) => {
  const { t } = useTranslation('automations');
  const { toast } = useToast();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: orpc.automations.key() });

  const onError = (error: Error) =>
    toast({
      variant: 'destructive',
      title: t('failed', 'Something went wrong'),
      description: messageOf(error),
    });

  const retry = useMutation(
    orpc.automations.retryRun.mutationOptions({ onSuccess: refresh, onError }),
  );

  const cancel = useMutation(
    orpc.automations.cancelRun.mutationOptions({ onSuccess: refresh, onError }),
  );

  return (
    <span className="ml-auto flex gap-2">
      {run.status === 'failed' && (
        <Button
          size="sm"
          variant="outline"
          disabled={retry.isPending}
          onClick={() => retry.mutate({ runId: run.id })}
        >
          <IconRefresh />
          {t('retry', 'Continue from the failed step')}
        </Button>
      )}
      {(run.status === 'running' || run.status === 'waiting') && (
        <Button
          size="sm"
          variant="outline"
          disabled={cancel.isPending}
          onClick={() => cancel.mutate({ runId: run.id })}
        >
          <IconPlayerStop />
          {t('cancel', 'Cancel')}
        </Button>
      )}
    </span>
  );
};

const RunDetail = ({ run }: { run: AutomationRun }) => {
  const { t } = useTranslation('automations');
  const fmt = useFormat();
  const canManage = useCan()('automations.manage');
  const startedBy = useStartedBy();

  const detail = useQuery(runQuery(run));

  return (
    <div className="space-y-3 p-4">
      <div className="flex items-center gap-2">
        <Badge variant={STATUS_VARIANT[run.status]}>{t(`status.${run.status}`, run.status)}</Badge>
        {run.goalReachedAt && <Badge variant="info">{t('goal-reached', 'Goal reached')}</Badge>}
        {run.subjectType && run.subjectId && (
          <Link
            className="text-sm underline"
            to={
              run.subjectType === 'customer'
                ? paths.contacts.customer(run.subjectId)
                : paths.contacts.company(run.subjectId)
            }
          >
            {t('open-subject', 'Open the {{type}}', { type: run.subjectType })}
          </Link>
        )}
        <span className="text-xs text-muted-foreground">
          {t('version', 'version {{version}}', { version: run.version })} · {startedBy(run)}
        </span>
        {canManage && <RunActions run={run} />}
      </div>
      {run.error && (
        <p className="rounded-md bg-destructive/10 p-2 font-mono text-xs text-destructive-text">
          {run.error}
        </p>
      )}
      {run.waitingUntil && (
        <p className="text-sm text-muted-foreground">
          {t('waiting-until', 'Waiting until')} {fmt.dateTime(run.waitingUntil)}
        </p>
      )}
      <QueryState query={detail} className="py-4">
        {({ steps }) => (
          <ol className="space-y-2">
            {steps.map((step) => (
              <StepEntry key={step.id} step={step} />
            ))}
          </ol>
        )}
      </QueryState>
    </div>
  );
};

const NoRuns = () => {
  const { t } = useTranslation('automations');

  return (
    <Empty>
      <Empty.Header>
        <Empty.Title>{t('no-runs', 'No runs yet')}</Empty.Title>
        <Empty.Description>
          <Listening>
            {t(
              'no-runs-description',
              'Runs appear here as soon as the trigger event happens and its conditions hold.',
            )}
          </Listening>
        </Empty.Description>
      </Empty.Header>
    </Empty>
  );
};

const RunList = ({ runs }: { runs: AutomationRun[] }) => {
  const { t } = useTranslation('automations');
  const [selected, setSelected] = useState<string | null>(null);
  const current = runs.find((run) => run.id === selected) ?? runs[0];
  const startedBy = useStartedBy();

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex w-80 shrink-0 flex-col border-r">
        <ScrollArea className="min-h-0 flex-1">
          <ul>
            {runs.map((run) => (
              <li key={run.id}>
                <button
                  type="button"
                  onClick={() => setSelected(run.id)}
                  className={cn(
                    'flex w-full items-center gap-2 border-b px-3 py-2 text-left text-sm hover:bg-muted',
                    current?.id === run.id && 'bg-muted',
                  )}
                >
                  <Badge variant={STATUS_VARIANT[run.status]}>
                    {t(`status.${run.status}`, run.status)}
                  </Badge>
                  <span className="truncate text-xs text-muted-foreground">
                    {run.subjectType
                      ? (run.subjectName ??
                        t('deleted-subject', 'A deleted {{type}}', { type: run.subjectType }))
                      : startedBy(run)}
                  </span>
                  <span className="ml-auto text-xs text-muted-foreground">
                    <When value={run.startedAt} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </ScrollArea>
      </div>
      <ScrollArea className="flex-1">
        {current && <RunDetail key={current.id} run={current} />}
      </ScrollArea>
    </div>
  );
};

/** Runs of an automation, newest first; each opens its step-by-step log. */
export const RunsPanel = ({ automationId }: { automationId: string }) => {
  const runs = useQuery(runsQuery(automationId));

  return (
    <QueryState
      query={runs}
      className="py-12"
      isEmpty={({ data }) => !data.length}
      empty={<NoRuns />}
    >
      {({ data }) => <RunList runs={data} />}
    </QueryState>
  );
};
