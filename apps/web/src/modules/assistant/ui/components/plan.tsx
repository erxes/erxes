import { type PLAN_STATUSES, PlanApi } from '@erxes/assistant-catalog';
import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { IconCheck, IconLoader2 } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useUiHost } from '../host';

type Status = (typeof PLAN_STATUSES)[number];

const Mark = ({ status, working }: { status: Status; working: boolean }) => {
  if (status === 'done') {
    return (
      <span className="grid size-5.5 shrink-0 place-items-center rounded-full bg-(--a2-good) text-white shadow-xs">
        <IconCheck className="size-3" stroke={3} />
      </span>
    );
  }

  if (status === 'current' && working) {
    return (
      <span className="grid size-5.5 shrink-0 place-items-center rounded-full border border-(--a2-accent) bg-(--a2-accent-soft) text-(--a2-accent-ink)">
        <IconLoader2 className="size-3.5 animate-spin" />
      </span>
    );
  }

  return (
    <span
      data-current={status === 'current' || undefined}
      className={cn(
        'grid size-5.5 shrink-0 place-items-center rounded-full border-2 bg-(--a2-surface-raised)',
        status === 'current' ? 'a2-plan-ring border-(--a2-accent)' : 'border-(--a2-border-strong)',
      )}
    >
      {status === 'current' && <span className="size-2 rounded-full bg-(--a2-accent)" />}
    </span>
  );
};

const PlanSteps = ({
  steps,
  working,
}: {
  steps: readonly { title: string; status: Status; note?: string }[];
  working: boolean;
}) => {
  const { t } = useTranslation('assistant');

  return (
    <ol aria-label={t('ui.plan', 'Plan')} className="flex flex-col gap-1.5">
      {steps.map((step) => (
        <li
          key={step.title}
          aria-current={step.status === 'current' ? 'step' : undefined}
          data-status={step.status}
          className={cn(
            'flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors',
            step.status === 'current'
              ? 'border-(--a2-accent) bg-(--a2-accent-soft)'
              : step.status === 'done'
                ? 'border-(--a2-border) bg-(--a2-surface-sunk)'
                : 'border-transparent bg-transparent',
          )}
        >
          <Mark status={step.status} working={working} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span
              className={cn(
                'text-sm leading-snug font-semibold tracking-tight text-(--a2-ink)',
                step.status === 'todo' && 'font-normal text-(--a2-ink-muted)',
              )}
            >
              {step.title}
            </span>
            {step.note && (
              <span className="truncate text-xs text-(--a2-ink-muted)">{step.note}</span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
};

export const Plan = createComponentImplementation(PlanApi, ({ props }) => {
  const host = useUiHost();
  const { t } = useTranslation('assistant');
  const steps = <PlanSteps steps={props.steps} working={host.working} />;

  if (host.stage) return host.stage.plan ? createPortal(steps, host.stage.plan) : null;

  const done = props.steps.filter((step) => step.status === 'done').length;

  return (
    <div className="a2-card flex min-w-60 flex-1 flex-col gap-4 p-5">
      <div className="flex flex-col gap-2.5 border-b border-(--a2-border) pb-3.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-sm font-semibold tracking-tight text-(--a2-ink)">
            {t('ui.plan', 'Plan')}
          </span>
          <span className="rounded-full border border-(--a2-border) bg-(--a2-surface-sunk) px-2.5 py-0.5 font-mono text-3xs font-semibold text-(--a2-ink-muted) tabular-nums">
            {done} / {props.steps.length}
          </span>
        </div>
        <div className="flex gap-1.5">
          {props.steps.map((step) => (
            <span
              key={step.title}
              aria-hidden
              className={cn(
                'h-1.5 flex-1 rounded-full transition-colors',
                step.status === 'done'
                  ? 'bg-(--a2-good)'
                  : step.status === 'current'
                    ? 'bg-(--a2-accent)'
                    : 'bg-(--a2-border-strong)',
              )}
            />
          ))}
        </div>
      </div>
      {steps}
    </div>
  );
});
