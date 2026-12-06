import { cn } from 'erxes-ui';
import { use, useEffect, useRef, useState } from 'react';
import { AgentTile } from './AgentParts';
import { AssistantAvatar } from './AssistantAvatar';
import { ChatAgentContext } from './chatAgent';
import { STATUS_TONE, ToolIcon } from './toolMeta';
import type { Step } from './transcriptRows';

const HOLD_MS = 650;

interface Action {
  label: string;
  step: Step | null;
}

const useSteadyAction = ({ label, step }: Action) => {
  const [slots, setSlots] = useState<{ shown: Action; previous: Action | null }>({
    shown: { label, step },
    previous: null,
  });

  const since = useRef(0);

  const stale =
    label === slots.shown.label &&
    (step?.key !== slots.shown.step?.key || step?.status !== slots.shown.step?.status);

  if (stale) setSlots((current) => ({ ...current, shown: { label, step } }));

  useEffect(() => {
    since.current = performance.now();
  }, []);

  useEffect(() => {
    if (label === slots.shown.label) return undefined;

    const timer = setTimeout(
      () => {
        since.current = performance.now();
        setSlots((current) => ({ shown: { label, step }, previous: current.shown }));
      },
      Math.max(0, since.current + HOLD_MS - performance.now()),
    );

    return () => clearTimeout(timer);
  }, [label, step, slots.shown.label]);

  const settle = () => setSlots((current) => ({ ...current, previous: null }));

  return { ...slots, settle };
};

const Mark = ({ step }: { step: Step | null }) => {
  const agent = use(ChatAgentContext);

  if (step) {
    return (
      <span
        key={step.key}
        className={cn(
          'icon-pop grid size-5 shrink-0 place-items-center rounded-full border bg-background',
          STATUS_TONE.running,
        )}
      >
        <ToolIcon step={step} className="size-3" />
      </span>
    );
  }

  return agent ? (
    <AgentTile agent={agent} size="sm" className="animate-pulse" />
  ) : (
    <AssistantAvatar size={20} state="thinking" />
  );
};

export const ThinkingLine = ({ label, step = null }: { label: string; step?: Step | null }) => {
  const { shown, previous, settle } = useSteadyAction({ label, step });

  return (
    <span className="flex min-w-0 items-center gap-2 text-sm">
      <Mark step={shown.step} />
      <span className="grid min-w-0 overflow-hidden">
        {previous && previous.label !== shown.label && (
          <span
            key={`out-${previous.label}`}
            aria-hidden
            onAnimationEnd={settle}
            className="action-exit col-start-1 row-start-1 min-w-0 truncate text-muted-foreground"
          >
            {previous.label}
          </span>
        )}
        <span
          key={`in-${shown.label}`}
          className="action-enter col-start-1 row-start-1 flex min-w-0"
        >
          <span className="min-w-0 truncate shimmer-text">{shown.label}</span>
        </span>
      </span>
    </span>
  );
};
