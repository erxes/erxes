import { type PLAN_STATUSES, PlanApi } from '@erxes/assistant-catalog';
import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { IconCheck } from '@tabler/icons-react';
import { cn, Spinner } from 'erxes-ui';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useUiHost } from '../host';

type Status = (typeof PLAN_STATUSES)[number];

const Mark = ({ status, working }: { status: Status; working: boolean }) => {
  if (status === 'done') {
    return (
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <IconCheck className="size-3" stroke={3} />
      </span>
    );
  }

  if (status === 'current' && working) {
    return (
      <span className="flex size-5 shrink-0 items-center justify-center">
        <Spinner size="sm" />
      </span>
    );
  }

  return (
    <span
      data-current={status === 'current' || undefined}
      className="flex size-5 shrink-0 items-center justify-center rounded-full border-2 bg-background data-current:border-primary data-current:ring-4 data-current:ring-primary/20"
    >
      {status === 'current' && <span className="size-2 rounded-full bg-primary" />}
    </span>
  );
};

export const PlanSteps = ({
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
          className="group relative flex gap-3 pb-5 last:pb-0"
        >
          {index < steps.length - 1 && (
            <span
              aria-hidden
              className={cn(
                'absolute top-6 bottom-1 left-2.5 w-px -translate-x-1/2 bg-border',
                step.status === 'done' && 'bg-primary',
              )}
            />
          )}
          <Mark status={step.status} working={working} />
          <span className="flex min-w-0 flex-col pt-px">
            <span className="text-sm leading-5 font-medium group-data-[status=todo]:font-normal group-data-[status=todo]:text-muted-foreground">
              {step.title}
            </span>
            {step.note && (
              <span className="truncate text-xs text-muted-foreground">{step.note}</span>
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

  return <div className="rounded-xl border bg-background p-4">{steps}</div>;
});
