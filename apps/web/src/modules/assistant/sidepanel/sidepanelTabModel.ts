import type { AgentFile, AssistantArtifact } from '@erxes/core-contract';
import type { CanvasFile } from '../artifacts/ArtifactCanvas';

/**
 * What the side panel beside a chat may hold open. A sub-agent and an artifact belong to the chat
 * of `threadId` and show beside it alone; the others stay as the member moves between chats.
 */
export type SidepanelTab =
  | { id: 'files'; kind: 'files' }
  | { id: 'subagents'; kind: 'subagents' }
  | { id: 'memory'; kind: 'memory' }
  | { id: string; kind: 'file'; fileId: string; path: string; actsAs: string | undefined }
  | { id: string; kind: 'subagent'; threadId: string; conversationId: number }
  | {
      id: string;
      kind: 'artifact';
      threadId: string;
      key: string;
      title: string;
      format: AssistantArtifact['format'];
    };

export interface SidepanelState {
  open: boolean;
  tabs: SidepanelTab[];
  activeId: string | null;
}

export const FILES_TAB: SidepanelTab = { id: 'files', kind: 'files' };

export const SUBAGENTS_TAB: SidepanelTab = { id: 'subagents', kind: 'subagents' };

export const MEMORY_TAB: SidepanelTab = { id: 'memory', kind: 'memory' };

export const fileTab = ({ id, path }: AgentFile, actsAs: string | undefined): SidepanelTab => ({
  id: `file:${id}`,
  kind: 'file',
  fileId: id,
  path,
  actsAs,
});

export const subagentTab = (threadId: string, conversationId: number): SidepanelTab => ({
  id: `subagent:${threadId}:${conversationId}`,
  kind: 'subagent',
  threadId,
  conversationId,
});

export const artifactTab = (threadId: string, { key, artifact }: CanvasFile): SidepanelTab => ({
  id: `artifact:${threadId}:${key}`,
  kind: 'artifact',
  threadId,
  key,
  title: artifact.title,
  format: artifact.format,
});

export const CLOSED: SidepanelState = { open: false, tabs: [], activeId: null };

/** The panel with the tab open and in front: where it was, or after the others. */
export const withTab = ({ tabs }: SidepanelState, tab: SidepanelTab): SidepanelState => ({
  open: true,
  tabs: tabs.some(({ id }) => id === tab.id)
    ? tabs.map((other) => (other.id === tab.id ? tab : other))
    : [...tabs, tab],
  activeId: tab.id,
});

/** The tabs that show beside a chat: not those of another one. */
export const tabsBeside = ({ tabs }: SidepanelState, threadId: string | null) =>
  tabs.filter((tab) => !('threadId' in tab) || tab.threadId === threadId);

/** The tab in front beside a chat, or null while the panel is closed or has none to show. */
export const activeBeside = (state: SidepanelState, threadId: string | null) => {
  if (!state.open) return null;

  const tabs = tabsBeside(state, threadId);

  return tabs.find(({ id }) => id === state.activeId) ?? tabs.at(-1) ?? null;
};

/** The panel without the tab. The one after it comes to the front, and the last one closes the panel. */
export const withoutTab = (
  state: SidepanelState,
  tabId: string,
  threadId: string | null,
): SidepanelState => {
  const shown = tabsBeside(state, threadId);
  const at = shown.findIndex(({ id }) => id === tabId);
  const rest = shown.filter(({ id }) => id !== tabId);
  const active = activeBeside(state, threadId)?.id ?? null;

  return {
    open: state.open && rest.length > 0,
    tabs: state.tabs.filter(({ id }) => id !== tabId),
    activeId: active === tabId ? ((rest[at] ?? rest.at(-1))?.id ?? null) : active,
  };
};
