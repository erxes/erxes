import type { Agent, AssistantAppearance, AssistantThread } from '@erxes/core-contract';
import { useQuery } from '@tanstack/react-query';
import type { TAssistantAgent } from 'erxes-ui';
import { createContext } from 'react';
import { pluginsQuery, usePluginText, usePluginTitle } from '~/modules/plugins/pluginText';
import { usePlugins } from '~/modules/plugins/usePlugins';
import { agentAppearance } from './AgentBloub';
import type { AssistantTab, ChatAgentRef } from './assistantState';

/** A plugin's agent as the chat shows it: the manifest's words and the plugin UI's look. */
export interface ChatAgent extends ChatAgentRef {
  name: string;
  summary: string | null;
  pluginTitle: string;
  icon: TAssistantAgent['icon'] | null;
  /** An agent made here has a face of its own in place of an icon. */
  face?: AssistantAppearance;
  Card: TAssistantAgent['Card'] | null;
  /** Its plugin is not installed here, has no `agents:run`, or no longer declares it. */
  off: boolean;
}

type MadeAgent = Pick<
  Agent,
  'id' | 'name' | 'instructions' | 'avatarBody' | 'avatarColor' | 'avatarExpression'
>;

/** An AI employee as its chat needs it; `runsOn` is null with no AI provider connected for it. */
export interface TeamAgent extends MadeAgent {
  userId: string;
  runsOn: unknown;
}

/** An agent made here, as the chat shows who it talks to; `role` says what kind it is. */
export const madeChatAgent = (agent: MadeAgent, role: string): ChatAgent => ({
  plugin: 'core',
  agentKey: agent.id,
  instance: agent.id,
  name: agent.name,
  summary: agent.instructions,
  pluginTitle: role,
  icon: null,
  face: agentAppearance(agent),
  Card: null,
  off: false,
});

type ThreadAgentFields = Pick<AssistantThread, 'plugin' | 'agentKey' | 'instance'>;

/** The agent a thread talks to, else the one a blank tab was opened for; null: the assistant. */
export const agentRefOf = (
  thread: ThreadAgentFields | undefined,
  tab?: Pick<AssistantTab, 'agent'>,
): ChatAgentRef | null => {
  if (thread?.plugin && thread.agentKey && thread.instance) {
    return { plugin: thread.plugin, agentKey: thread.agentKey, instance: thread.instance };
  }

  return tab?.agent ?? null;
};

export const useChatAgent = (ref: ChatAgentRef | null): ChatAgent | null => {
  const registry = useQuery(pluginsQuery());
  const { plugins } = usePlugins();
  const text = usePluginText();
  const title = usePluginTitle();

  if (!ref) return null;

  const installed = registry.data?.data.find((plugin) => plugin.name === ref.plugin);
  const declared = installed?.manifest?.agents?.find((agent) => agent.key === ref.agentKey);
  const runs = installed?.installation?.grantedScopes.includes('agents:run') ?? false;
  const active = installed?.installation?.status === 'active';

  const look = plugins
    .find((plugin) => plugin.plugin === ref.plugin)
    ?.config.assistantAgents.find((agent) => agent.key === ref.agentKey);

  return {
    ...ref,
    name: declared ? text(ref.plugin, declared.name) : ref.agentKey,
    summary: declared ? text(ref.plugin, declared.summary) : null,
    pluginTitle: title(ref.plugin),
    icon: look?.icon ?? null,
    Card: look?.Card ?? null,
    off: registry.isSuccess && !(active && runs && declared),
  };
};

/** The agent the conversation on screen talks to; null for the assistant. */
export const ChatAgentContext = createContext<ChatAgent | null>(null);
