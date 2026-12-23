import { use, useEffect, useRef, useState } from 'react';
import { AgentBloub } from './AgentBloub';
import { AgentTile } from './AgentParts';
import { AssistantAvatar } from './AssistantAvatar';
import { ChatAgentContext } from './chatAgent';

const HOLD_MS = 650;

const useSteadyLabel = (label: string) => {
  const [slots, setSlots] = useState<{ shown: string; previous: string | null }>({
    shown: label,
    previous: null,
  });

  const since = useRef(0);

  useEffect(() => {
    since.current = performance.now();
  }, []);

  useEffect(() => {
    if (label === slots.shown) return undefined;

    const timer = setTimeout(
      () => {
        since.current = performance.now();
        setSlots((current) => ({ shown: label, previous: current.shown }));
      },
      Math.max(0, since.current + HOLD_MS - performance.now()),
    );

    return () => clearTimeout(timer);
  }, [label, slots.shown]);

  const settle = () => setSlots((current) => ({ ...current, previous: null }));

  return { ...slots, settle };
};

const Mark = () => {
  const agent = use(ChatAgentContext);

  if (agent?.face) return <AgentBloub appearance={agent.face} size="xs" state="thinking" />;

  return agent ? (
    <AgentTile agent={agent} size="sm" className="animate-pulse" />
  ) : (
    <AssistantAvatar size={20} state="thinking" />
  );
};

export const ThinkingLine = ({ label }: { label: string }) => {
  const { shown, previous, settle } = useSteadyLabel(label);

  return (
    <span className="flex min-w-0 items-center gap-2 text-sm font-normal">
      <Mark />
      <span className="grid min-w-0 overflow-hidden">
        {previous && previous !== shown && (
          <span
            key={`out-${previous}`}
            aria-hidden
            onAnimationEnd={settle}
            className="action-exit col-start-1 row-start-1 min-w-0 truncate text-muted-foreground"
          >
            {previous}
          </span>
        )}
        <span key={`in-${shown}`} className="action-enter col-start-1 row-start-1 flex min-w-0">
          <span className="min-w-0 truncate shimmer-text">{shown}</span>
        </span>
      </span>
    </span>
  );
};
