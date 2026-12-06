import type { AssistantWork } from '@erxes/core-contract';
import { IconCircleCheckFilled } from '@tabler/icons-react';
import { cn, IconTip } from 'erxes-ui';

type Steps = AssistantWork['steps'];

export const LiveDot = () => (
  <span aria-hidden className="relative flex size-2">
    <span className="absolute inset-0 animate-ping rounded-full bg-primary opacity-60" />
    <span className="relative size-2 rounded-full bg-primary" />
  </span>
);

const currentOf = (steps: Steps) => steps.findIndex((step) => !step.done);

export const Segments = ({ steps, live = false }: { steps: Steps; live?: boolean }) => {
  const current = live ? currentOf(steps) : -1;

  return (
    <div className="flex gap-1">
      {steps.map((step, index) => (
        <IconTip key={step.title} label={step.title}>
          <div
            className={cn(
              'h-1.5 flex-1 rounded-full',
              step.done && (live ? 'bg-primary' : 'bg-success'),
              index === current && 'progress-sheen',
              !step.done && index !== current && live && 'bg-accent',
              !step.done && !live && 'border border-dashed border-muted-foreground',
            )}
          />
        </IconTip>
      ))}
    </div>
  );
};

export const Progress = ({ steps }: { steps: Steps }) => {
  const current = currentOf(steps);
  const step = steps[current];

  if (!step) return null;

  return (
    <div className="flex flex-col gap-2.5">
      <p className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-base font-medium">{step.title}</span>
        <span className="flex-none text-xs text-muted-foreground tabular-nums">
          {current + 1}/{steps.length}
        </span>
      </p>
      <Segments steps={steps} live />
    </div>
  );
};

export const StepList = ({ steps, working }: { steps: Steps; working: boolean }) => {
  const current = working ? currentOf(steps) : -1;

  return (
    <ol className="flex flex-col gap-1.5 pt-1.5">
      {steps.map((step, index) => (
        <li key={step.title} className="flex items-center gap-2 text-sm">
          <span className="flex size-4 flex-none items-center justify-center">
            {step.done ? (
              <IconCircleCheckFilled aria-hidden className="size-4 text-success" />
            ) : index === current ? (
              <LiveDot />
            ) : (
              <span
                className={cn(
                  'size-2 rounded-full border border-muted-foreground',
                  step.skipped && 'border-dashed',
                )}
              />
            )}
          </span>
          <span
            className={cn(
              'min-w-0',
              !step.done && index !== current && 'text-muted-foreground',
              step.skipped && 'line-through',
            )}
          >
            {step.title}
          </span>
        </li>
      ))}
    </ol>
  );
};
