import type { PluginAgentAudience } from '@erxes/core-contract';
import type { Db } from '@erxes/core-db';
import { installedPlugins } from '~/modules/apiTools/plugins';
import { memoryExtension } from './memory/memoryExtension';
import { BUILT_IN_SKILLS, pluginSkills } from './skills/builtIn';
import { skillsExtension } from './skills/skillsExtension';
import { WEB_RESEARCH_SKILL } from './skills/webResearch';

export interface AgentOwner {
  ownerKind: 'agent' | 'plugin_agent';
  ownerId: string;
}

interface Mind {
  orgId: string;
  owner: AgentOwner;
  memory: boolean;
  trusted: boolean;
  customerId: string | null;
  audience: PluginAgentAudience;
}

const teamSkills = BUILT_IN_SKILLS.filter((skill) => skill !== WEB_RESEARCH_SKILL);

export const agentMind = async (tx: Db, mind: Mind) => {
  const plugin = pluginSkills(await installedPlugins(tx));

  const memory = memoryExtension({
    orgId: mind.orgId,
    ...mind.owner,
    customerId: mind.customerId,
    enabled: mind.memory,
    canWrite: mind.trusted || mind.customerId !== null,
  });

  const skills = skillsExtension({
    orgId: mind.orgId,
    owner: mind.owner,
    fixed: mind.audience === 'team' ? [...teamSkills, ...plugin] : plugin,
    canWrite: mind.trusted,
  });

  return {
    tools: [...skills.tools, ...memory.tools],
    sections: [...skills.sections, ...memory.sections],
  };
};
