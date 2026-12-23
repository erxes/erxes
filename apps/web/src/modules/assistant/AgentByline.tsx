import { AgentBloub, agentAppearance } from './AgentBloub';
import { useSharedChat } from './sharedChat';

/** Leaves the column the faces stand in, so every message of a shared chat starts on one line. */
export const BESIDE_FACE = 'sm:pl-8';

/** Over a reply in a chat the team shares: which AI employee wrote it. */
export const AgentByline = () => {
  const shared = useSharedChat();

  if (!shared) return null;

  return (
    <div className="flex min-w-0 items-center gap-2 sm:-ml-8">
      <span className="grid size-6 shrink-0 place-items-center">
        <AgentBloub appearance={agentAppearance(shared.agent)} size="xs" />
      </span>
      <span className="truncate text-xs font-medium text-foreground">{shared.agent.name}</span>
    </div>
  );
};
