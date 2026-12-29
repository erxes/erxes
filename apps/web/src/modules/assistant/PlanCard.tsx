import {
  IconAlertTriangle,
  IconCircleCheckFilled,
  IconCircleXFilled,
  IconListCheck,
  IconMinus,
  IconPlayerPause,
  IconPlayerStop,
} from '@tabler/icons-react';
import { cn, Collapsible, IconTip } from 'erxes-ui';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type DisplayStepStatus,
  type PlanStateKind,
  type ResolvedPlan,
  type ResolvedPlanStep,
  resolvePlanView,
  type TurnOutcome,
  type TurnPlan,
} from './planState';
import { LiveDot } from './works/AgentSteps';

const CARD_TONE: Record<PlanStateKind, string> = {
  running: 'border-primary/25',
  completed: 'border-border',
  skipped: 'border-border',
  stopped: 'border-warning/40',
  interrupted: 'border-destructive/30',
  failed: 'border-destructive/30',
  paused: 'border-warning/40',
  incomplete: 'border-warning/40',
};

const SEGMENT_TONE = (status: DisplayStepStatus, live: boolean) => {
  switch (status) {
    case 'done':
      return live ? 'bg-primary' : 'bg-success';
    case 'in_progress':
      return 'progress-sheen';
    case 'failed':
    case 'interrupted':
      return 'bg-destructive';
    case 'stopped':
    case 'incomplete':
      return 'bg-warning';
    case 'skipped':
      return 'bg-muted-foreground/30';
    case 'pending':
      return live ? 'bg-accent' : 'bg-muted';
  }
};

const StateIcon = ({ state }: { state: PlanStateKind }) => {
  switch (state) {
    case 'running':
      return <LiveDot />;
    case 'completed':
      return <IconCircleCheckFilled aria-hidden className="size-4 text-success" />;
    case 'failed':
      return <IconCircleXFilled aria-hidden className="size-4 text-destructive-text" />;
    case 'interrupted':
      return <IconAlertTriangle aria-hidden className="size-4 text-destructive-text" />;
    case 'stopped':
      return <IconPlayerStop aria-hidden className="size-4 text-warning-text" />;
    case 'paused':
      return <IconPlayerPause aria-hidden className="size-4 text-warning-text" />;
    case 'incomplete':
      return <IconAlertTriangle aria-hidden className="size-4 text-warning-text" />;
    case 'skipped':
      return <IconListCheck aria-hidden className="size-4 text-muted-foreground" />;
  }
};

const StepIcon = ({ status }: { status: DisplayStepStatus }) => {
  switch (status) {
    case 'done':
      return <IconCircleCheckFilled aria-hidden className="size-4 text-success" />;
    case 'in_progress':
      return <LiveDot />;
    case 'failed':
      return <IconCircleXFilled aria-hidden className="size-4 text-destructive-text" />;
    case 'interrupted':
      return <IconAlertTriangle aria-hidden className="size-4 text-destructive-text" />;
    case 'stopped':
      return <IconPlayerStop aria-hidden className="size-3.5 text-warning-text" />;
    case 'incomplete':
      return <span aria-hidden className="size-2.5 rounded-full border-2 border-warning" />;
    case 'skipped':
      return <IconMinus aria-hidden className="size-3.5 text-muted-foreground" />;
    case 'pending':
      return <span aria-hidden className="size-2 rounded-full border border-muted-foreground" />;
  }
};

const badgeFor = (
  resolved: ResolvedPlan,
  t: TFunction<'assistant'>,
): { label: string; tone: string } | null => {
  switch (resolved.state) {
    case 'running':
    case 'completed':
      return null;
    case 'stopped':
      return { label: t('plan.stopped', 'Stopped'), tone: 'bg-warning-soft text-warning-text' };
    case 'interrupted':
      return {
        label: t('plan.interrupted', 'Interrupted'),
        tone: 'bg-destructive/10 text-destructive-text',
      };
    case 'failed':
      return {
        label: t('plan.failed', {
          count: resolved.failedCount,
          defaultValue_one: '{{count}} failed',
          defaultValue_other: '{{count}} failed',
        }),
        tone: 'bg-destructive/10 text-destructive-text',
      };
    case 'paused':
      return { label: t('plan.paused', 'Paused'), tone: 'bg-warning-soft text-warning-text' };
    case 'incomplete':
      return {
        label: t('plan.incomplete', 'Incomplete'),
        tone: 'bg-warning-soft text-warning-text',
      };
    case 'skipped':
      return { label: t('plan.skipped', 'Skipped'), tone: 'bg-muted text-muted-foreground' };
  }
};

const stepStatusTag = (status: DisplayStepStatus, t: TFunction<'assistant'>) => {
  switch (status) {
    case 'stopped':
      return t('plan.step-stopped', 'Stopped');
    case 'interrupted':
      return t('plan.step-interrupted', 'Interrupted');
    case 'incomplete':
      return t('plan.step-incomplete', 'Not finished');
    case 'skipped':
      return t('plan.step-skipped', 'Skipped');
    default:
      return null;
  }
};

const headingFor = (resolved: ResolvedPlan, t: TFunction<'assistant'>) => {
  if (resolved.title) return resolved.title;

  if (resolved.state === 'running' && resolved.activeStep) return resolved.activeStep;

  if (resolved.state === 'completed') return t('plan.completed', 'Plan completed');

  return t('plan.title', 'Plan');
};

const StepItem = ({ step, t }: { step: ResolvedPlanStep; t: TFunction<'assistant'> }) => {
  const tag = stepStatusTag(step.status, t);

  return (
    <li className="flex items-start gap-2.5 text-sm">
      <span className="mt-0.5 flex size-4 flex-none items-center justify-center">
        <StepIcon status={step.status} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span
            className={cn(
              'min-w-0 break-words',
              step.status === 'in_progress' && 'font-medium text-foreground',
              step.status === 'failed' && 'text-destructive-text',
              (step.status === 'pending' || step.status === 'skipped') && 'text-muted-foreground',
              step.status === 'skipped' && 'line-through',
            )}
          >
            {step.title}
          </span>
          {tag && <span className="text-xs text-muted-foreground">{tag}</span>}
        </div>
        {step.note && (
          <p
            className={cn(
              'mt-0.5 text-xs break-words',
              step.status === 'failed' || step.status === 'interrupted'
                ? 'text-destructive-text'
                : 'text-muted-foreground',
            )}
          >
            {step.note}
          </p>
        )}
      </div>
    </li>
  );
};

export const PlanCard = ({ plan, outcome }: { plan: TurnPlan; outcome: TurnOutcome }) => {
  const { t } = useTranslation('assistant');
  const resolved = resolvePlanView(plan, outcome);
  const [override, setOverride] = useState<boolean | null>(null);
  const open = override ?? resolved.defaultOpen;
  const badge = badgeFor(resolved, t);
  const live = resolved.state === 'running';
  const heading = headingFor(resolved, t);

  return (
    <div className={cn('rounded-xl border bg-card', CARD_TONE[resolved.state])}>
      <Collapsible open={open} onOpenChange={setOverride} className="flex flex-col">
        <div className="flex flex-col gap-2 px-3.5 py-2.5">
          <Collapsible.Trigger className="flex w-full cursor-pointer text-left">
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <span className="flex size-4 flex-none items-center justify-center">
                <StateIcon state={resolved.state} />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                {heading}
              </span>
              {badge && (
                <span
                  className={cn(
                    'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
                    badge.tone,
                  )}
                >
                  {badge.label}
                </span>
              )}
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {resolved.doneCount}/{resolved.total}
              </span>
              <span className="flex shrink-0 text-muted-foreground">
                <Collapsible.TriggerIcon className="size-3 shrink-0" />
              </span>
            </span>
          </Collapsible.Trigger>
          <progress
            className="sr-only"
            value={resolved.doneCount}
            max={resolved.total}
            aria-label={t('plan.progress', 'Plan progress: {{done}} of {{total}} steps done', {
              done: resolved.doneCount,
              total: resolved.total,
            })}
          />
          <div className="flex gap-1">
            {resolved.steps.map((step) => (
              <IconTip key={step.key} label={step.title}>
                <div className={cn('h-1.5 flex-1 rounded-full', SEGMENT_TONE(step.status, live))} />
              </IconTip>
            ))}
          </div>
        </div>
        <Collapsible.Panel>
          <ol className="flex flex-col gap-2 border-t px-3.5 py-3">
            {resolved.steps.map((step) => (
              <StepItem key={step.key} step={step} t={t} />
            ))}
          </ol>
        </Collapsible.Panel>
      </Collapsible>
    </div>
  );
};
