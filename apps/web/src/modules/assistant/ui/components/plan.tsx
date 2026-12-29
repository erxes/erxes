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
    <ol aria-label={t('ui.plan', 'Plan')} className="flex flex-col">
      {steps.map((step, index) => (
        <li
          key={step.title}
          aria-current={step.status === 'current' ? 'step' : undefined}
          data-status={step.status}
          className="group relative flex gap-3 pb-4.5 last:pb-0"
        >
          {index < steps.length - 1 && (
            <span
              aria-hidden
              className={cn(
                'absolute top-6.5 bottom-1 left-2.75 w-0.5 -translate-x-1/2 rounded-full bg-(--a2-border-strong)',
                step.status === 'done' && 'bg-(--a2-good)',
              )}
            />
          )}
          <Mark status={step.status} working={working} />
          <span className="flex min-w-0 flex-col pt-0.5">
            <span
              className={cn(
                'text-sm leading-snug font-medium text-(--a2-ink)',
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
  const steps = <PlanSteps steps={props.steps} working={host.working} />;

  if (host.stage) return host.stage.plan ? createPortal(steps, host.stage.plan) : null;

  return <div className="a2-card p-4">{steps}</div>;
});
