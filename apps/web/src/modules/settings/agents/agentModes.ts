import type { SavedAgent } from './savedAgent';

/** The parts of an agent's page, one at a time; `?tab=` names the open one. */
export type AgentMode = 'chat' | 'try' | 'files' | 'workflows' | 'settings' | 'about';

/** The `?tab=` a mode opens at. */
export const MODE_TABS: Record<AgentMode, string | null> = {
  chat: null,
  try: null,
  files: 'files',
  workflows: 'workflows',
  settings: 'setup',
  about: 'about',
};

/** The active team member, if this agent has one. */
export const employeeOf = (saved: SavedAgent) =>
  saved.inTeam && saved.userId ? { ...saved, userId: saved.userId } : null;

export const modesOf = (
  saved: SavedAgent,
  { manages, seesWorkflows }: { manages: boolean; seesWorkflows: boolean },
): AgentMode[] => {
  if (!employeeOf(saved)) return manages ? ['try', 'settings'] : ['about'];
  const modes: AgentMode[] = ['chat', 'files'];

  if (seesWorkflows) modes.push('workflows');

  if (manages) modes.push('settings');

  return modes;
};

export const modeAt = (tab: string | null, modes: AgentMode[]): AgentMode => {
  const [first = 'about'] = modes;

  if (!tab || tab === 'chat') return first;

  if (tab === 'about') {
    if (first !== 'chat') return first;

    return modes.includes('settings') ? 'settings' : 'about';
  }

  if (tab === 'files' || tab === 'workflows') return modes.includes(tab) ? tab : first;

  return modes.includes('settings') ? 'settings' : first;
};
