import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { CalloutApi, FlowApi, SuggestionsApi } from '@erxes/assistant-catalog';
import {
  IconAlertTriangle,
  IconArrowsSplit,
  IconArrowUpRight,
  IconBolt,
  IconCircleCheck,
  IconClockHour4,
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
    border: 'var(--a2-info-border)',
    wash: 'var(--a2-info-soft)',
    rail: 'bg-(--a2-info)',
    badge: 'border-(--a2-info-border) bg-(--a2-info-soft) text-(--a2-info-ink)',
  },
  good: {
    icon: IconCircleCheck,
    border: 'var(--a2-good-border)',
    wash: 'var(--a2-good-soft)',
    rail: 'bg-(--a2-good)',
    badge: 'border-(--a2-good-border) bg-(--a2-good-soft) text-(--a2-good-ink)',
  },
  warning: {
    icon: IconAlertTriangle,
    border: 'var(--a2-warning-border)',
    wash: 'var(--a2-warning-soft)',
    rail: 'bg-(--a2-warning)',
    badge: 'border-(--a2-warning-border) bg-(--a2-warning-soft) text-(--a2-warning-ink)',
  },
  bad: {
    icon: IconX,
    border: 'var(--a2-bad-border)',
    wash: 'var(--a2-bad-soft)',
    rail: 'bg-(--a2-bad)',
    badge: 'border-(--a2-bad-border) bg-(--a2-bad-soft) text-(--a2-bad-ink)',
  },
} as const;

export const Callout = createComponentImplementation(CalloutApi, ({ props, buildChild }) => {
  const tone = CALLOUT_TONES[props.tone ?? 'info'];
  const text = optionalText(props.text);

  return (
    <div
      role="note"
      style={{ '--a2-callout-border': tone.border, '--a2-callout-wash': tone.wash }}
      className="a2-callout flex min-w-0 items-center gap-3 px-4 py-3"
    >
      <span
        aria-hidden
        className={cn('absolute inset-y-2.5 left-0 w-0.75 rounded-r-full', tone.rail)}
      />
      <span
        className={cn('grid size-7.5 shrink-0 place-items-center rounded-lg border', tone.badge)}
      >
        <tone.icon aria-hidden className="size-4" stroke={2} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm leading-snug font-medium text-(--a2-ink)">
          {textOf(props.title)}
        </span>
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
        <li key={at} className="a2-flow-step flex min-w-0 items-start gap-3 pb-4 last:pb-0">
          <span
            className={cn(
              'relative z-1 grid size-7 shrink-0 place-items-center rounded-lg border',
              style.node,
            )}
          >
            <StepIcon aria-hidden className="size-3.5" stroke={2} />
          </span>
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5 pt-1">
            <span className="rounded-sm bg-(--a2-surface-sunk) px-1.5 py-0.5 font-mono text-3xs font-semibold tracking-wider text-(--a2-ink-muted) uppercase">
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
          <span>{item}</span>
          <IconArrowUpRight aria-hidden className="size-3.5 shrink-0 text-(--a2-ink-subtle)" />
        </button>
      ))}
    </div>
  );
});

export const Flow = createComponentImplementation(FlowApi, ({ props }) => (
  <div className="a2-card @container flex min-w-72 flex-1 flex-col gap-4 p-4">
    {props.title && (
      <div className="flex items-center justify-between gap-2 border-b border-(--a2-border) pb-3">
        <span className="min-w-0 truncate text-sm font-semibold tracking-tight text-(--a2-ink)">
          {props.title}
        </span>
        <span className="shrink-0 rounded-md border border-(--a2-border) bg-(--a2-surface-sunk) px-2 py-0.5 font-mono text-3xs whitespace-nowrap text-(--a2-ink-muted)">
          {props.steps.length} steps
        </span>
      </div>
    )}
    <Steps steps={props.steps} />
    {props.branches && props.branches.length > 0 && (
      <div className="grid gap-3 border-t border-(--a2-border) pt-3.5 @md:grid-cols-2">
        {numbered(props.branches).map(({ item: branch, at }) => (
          <div
            key={at}
            className="flex min-w-0 flex-col gap-3 rounded-xl border border-(--a2-border) bg-(--a2-surface-sunk) p-3.5"
          >
            <span className="self-start rounded-md border border-(--a2-border) bg-(--a2-surface-raised) px-2 py-0.5 text-2xs font-medium text-(--a2-ink)">
              {branch.label}
            </span>
            <Steps steps={branch.steps} />
          </div>
        ))}
      </div>
    )}
  </div>
));
