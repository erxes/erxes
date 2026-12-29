import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { CalloutApi, FlowApi, SuggestionsApi } from '@erxes/assistant-catalog';
import {
  IconAlertTriangle,
  IconArrowsSplit,
  IconBolt,
  IconCircleCheck,
  IconClockHour4,
  IconCornerDownRight,
  IconInfoCircle,
  IconPlayerPlay,
  IconX,
  type Icon,
} from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { useUiHost } from '../host';
import { numbered } from './children';
import { CellText } from './data';
import { optionalText, textOf } from './values';

const CALLOUT_TONES = {
  info: {
    icon: IconInfoCircle,
    shell: 'border-(--a2-info-border) bg-(--a2-info-soft)',
    rail: 'bg-(--a2-info)',
    badge: 'bg-(--a2-info-soft) text-(--a2-info-ink)',
  },
  good: {
    icon: IconCircleCheck,
    shell: 'border-(--a2-good-border) bg-(--a2-good-soft)',
    rail: 'bg-(--a2-good)',
    badge: 'bg-(--a2-good-soft) text-(--a2-good-ink)',
  },
  warning: {
    icon: IconAlertTriangle,
    shell: 'border-(--a2-warning-border) bg-(--a2-warning-soft)',
    rail: 'bg-(--a2-warning)',
    badge: 'bg-(--a2-warning-soft) text-(--a2-warning-ink)',
  },
  bad: {
    icon: IconX,
    shell: 'border-(--a2-bad-border) bg-(--a2-bad-soft)',
    rail: 'bg-(--a2-bad)',
    badge: 'bg-(--a2-bad-soft) text-(--a2-bad-ink)',
  },
} as const;

export const Callout = createComponentImplementation(CalloutApi, ({ props, buildChild }) => {
  const tone = CALLOUT_TONES[props.tone ?? 'info'];
  const text = optionalText(props.text);

  return (
    <div
      role="note"
      className={cn(
        'relative flex min-w-0 items-center gap-3 overflow-hidden rounded-xl border px-3.5 py-3',
        tone.shell,
      )}
    >
      <span aria-hidden className={cn('absolute inset-y-0 left-0 w-1', tone.rail)} />
      <span
        className={cn(
          'grid size-7 shrink-0 place-items-center rounded-lg border border-(--a2-border)',
          tone.badge,
        )}
      >
        <tone.icon aria-hidden className="size-4" stroke={2} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold text-(--a2-ink)">{textOf(props.title)}</span>
        {text && <span className="text-xs leading-relaxed text-(--a2-ink-muted)">{text}</span>}
      </div>
      {props.action && <div className="shrink-0">{buildChild(props.action)}</div>}
    </div>
  );
});

const STEP_STYLES: Record<
  'trigger' | 'if' | 'action' | 'wait',
  { icon: Icon; tag: string; node: string }
> = {
  trigger: {
    icon: IconPlayerPlay,
    tag: 'Trigger',
    node: 'border-(--a2-good-border) bg-(--a2-good-soft) text-(--a2-good-ink)',
  },
  if: {
    icon: IconArrowsSplit,
    tag: 'If',
    node: 'border-(--a2-warning-border) bg-(--a2-warning-soft) text-(--a2-warning-ink)',
  },
  action: {
    icon: IconBolt,
    tag: 'Action',
    node: 'border-(--a2-info-border) bg-(--a2-info-soft) text-(--a2-info-ink)',
  },
  wait: {
    icon: IconClockHour4,
    tag: 'Wait',
    node: 'border-(--a2-border-strong) bg-(--a2-accent-soft) text-(--a2-accent-ink)',
  },
};

type FlowStep = { kind: keyof typeof STEP_STYLES; text: string };

const Steps = ({ steps }: { steps: readonly FlowStep[] }) => (
  <ol className="flex min-w-0 flex-col">
    {numbered(steps).map(({ item: step, at }) => {
      const style = STEP_STYLES[step.kind];
      const StepIcon = style.icon;

      return (
        <li
          key={at}
          className="relative flex min-w-0 items-start gap-3 pb-3.5 last:pb-0 before:absolute before:top-7 before:bottom-0 before:left-3.5 before:w-px before:bg-(--a2-border-strong) last:before:hidden"
        >
          <span
            className={cn('grid size-7 shrink-0 place-items-center rounded-lg border', style.node)}
          >
            <StepIcon aria-hidden className="size-3.5" stroke={2} />
          </span>
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5 pt-1">
            <span className="text-2xs font-semibold tracking-wider text-(--a2-ink-subtle) uppercase">
              {style.tag}
            </span>
            <span className="min-w-0 text-sm leading-snug text-(--a2-ink)">
              <CellText text={step.text} />
            </span>
          </div>
        </li>
      );
    })}
  </ol>
);

export const Suggestions = createComponentImplementation(SuggestionsApi, ({ props }) => {
  const host = useUiHost();

  return (
    <div className="flex min-w-0 flex-wrap gap-2">
      {numbered(props.items).map(({ item, at }) => (
        <button
          key={at}
          type="button"
          disabled={!host.live}
          className="a2-suggestion"
          onClick={() => host.ask(item)}
        >
          <IconCornerDownRight aria-hidden className="size-3.5 shrink-0 text-(--a2-accent-ink)" />
          <span>{item}</span>
        </button>
      ))}
    </div>
  );
});

export const Flow = createComponentImplementation(FlowApi, ({ props }) => (
  <div className="a2-card @container flex min-w-0 flex-col gap-3.5 p-4">
    {props.title && (
      <span className="text-sm font-semibold tracking-tight text-(--a2-ink)">{props.title}</span>
    )}
    <Steps steps={props.steps} />
    {props.branches && props.branches.length > 0 && (
      <div className="grid gap-2.5 border-t border-(--a2-border) pt-3 @md:grid-cols-2">
        {numbered(props.branches).map(({ item: branch, at }) => (
          <div
            key={at}
            className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-dashed border-(--a2-border-strong) bg-(--a2-surface-sunk) p-3"
          >
            <span className="self-start rounded-full border border-(--a2-border) bg-(--a2-surface-raised) px-2.5 py-0.5 text-2xs font-semibold tracking-wide text-(--a2-ink-muted) uppercase">
              {branch.label}
            </span>
            <Steps steps={branch.steps} />
          </div>
        ))}
      </div>
    )}
  </div>
));
