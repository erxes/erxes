import { type Agent, madeAgentId, pluginAgentOf } from './agent';

const agents = new Map<string, Agent>();

/** Makes an agent available by its name; the app registers each agent once at start. */
export const registerAgent = (agent: Agent) => {
  agents.set(agent.name, agent);
};

let madeAgents: ((id: string) => Agent) | undefined;

/** How agents admins make (`agent.<id>`) run; the app sets it once at start. */
export const registerMadeAgents = (make: (id: string) => Agent) => {
  madeAgents = make;
};

let pluginAgents: ((plugin: string, key: string) => Agent) | undefined;

/** How plugins' agents (`plugin.<plugin>.<key>`) run; the app sets it once at start. */
export const registerPluginAgents = (make: (plugin: string, key: string) => Agent) => {
  pluginAgents = make;
};

/**
 * A registered agent, one an admin made (`agent.<id>`), whose setup reads its row, or a plugin's
 * (`plugin.<plugin>.<key>`), whose setup asks the plugin.
 */
export const agentByName = (name: string) => {
  const id = madeAgentId(name);
  const plugin = pluginAgentOf(name);

  if (agents.has(name)) return agents.get(name);

  if (id !== null) return madeAgents?.(id);

  return plugin ? pluginAgents?.(plugin.plugin, plugin.key) : undefined;
};

export const agentNamed = (name: string) => {
  const agent = agentByName(name);

  if (!agent) throw new Error(`No agent is named ${name}`);

  return agent;
};
