import type { TeamAgent } from '~/modules/assistant/chatAgent';
import type { SavedAgent } from './savedAgent';

/** The parts of an agent's page, one at a time; `?tab=` names the open one. */
export type AgentMode = 'chat' | 'workflows' | 'settings' | 'about';

/** The `?tab=` that opens the chat with its files beside it. */
export const FILES_LINK = 'files';

/** The `?tab=` a mode opens at. */
export const MODE_TABS: Record<AgentMode, string | null> = {
  chat: null,
  workflows: 'workflows',
  settings: 'setup',
  about: 'about',
};

/** An AI employee on the team, which its page chats with; null for a customer agent. */
export const employeeOf = (saved: SavedAgent): TeamAgent | null =>
  saved.inTeam && saved.userId ? { ...saved, userId: saved.userId } : null;

/**
 * What the member may open, the first by default: the chat (a manager's test of a customer
 * agent), an AI employee's workflows, and its settings, or for who does not manage it its job.
 */
export const modesOf = (
  saved: SavedAgent,
  { manages, seesWorkflows }: { manages: boolean; seesWorkflows: boolean },
): AgentMode[] => {
  const employee = employeeOf(saved) !== null;

  if (!employee && !manages) return ['about'];

  return [
    'chat',
    ...(employee && seesWorkflows ? (['workflows'] as const) : []),
    manages ? 'settings' : 'about',
  ];
};

/** The mode a `?tab=` opens: each tab but the files and the workflows is one of the last mode's. */
export const modeAt = (tab: string | null, modes: AgentMode[]): AgentMode => {
  const [first = 'about'] = modes;

  if (tab === null || tab === FILES_LINK) return first;

  if (tab === 'workflows') return modes.includes(tab) ? tab : first;

  return modes.at(-1) ?? first;
};
