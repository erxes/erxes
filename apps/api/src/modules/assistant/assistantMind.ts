import { type Db, withOrg } from '@erxes/core-db';
import type { InstalledPlugin } from '~/modules/apiTools/plugins';
import { agentMemoryOn } from '~/modules/agents/agentMind';
import { memoryExtension } from '~/modules/agents/memory/memoryExtension';
import { BUILT_IN_SKILLS, pluginSkills } from '~/modules/agents/skills/builtIn';
import { skillsExtension } from '~/modules/agents/skills/skillsExtension';
import { memoryOn } from './appearance.service';

interface Self {
  orgId: string;
  userId: string;
  agent: { id: string; memory: boolean } | undefined;
  plugins: InstalledPlugin[];
  canManageOrg: () => Promise<boolean>;
}

export const assistantMind = async (tx: Db, self: Self) => {
  const owner = self.agent
    ? { ownerKind: 'agent' as const, ownerId: self.agent.id }
    : { ownerKind: 'member' as const, ownerId: self.userId };

  const { agent, orgId, userId } = self;

  const memory = memoryExtension({
    orgId,
    ...owner,
    customerId: null,
    enabled: agent ? agent.memory : await memoryOn(tx, userId),
    canWrite: true,
    isEnabled: () =>
      agent ? agentMemoryOn(orgId, agent.id) : withOrg(orgId, (live) => memoryOn(live, userId)),
  });

  const skills = skillsExtension({
    orgId: self.orgId,
    owner,
    fixed: [...BUILT_IN_SKILLS, ...pluginSkills(self.plugins)],
    canWrite: true,
    canManageOrg: self.canManageOrg,
  });

  return {
    tools: [...skills.tools, ...memory.tools],
    sections: [...skills.sections, ...memory.sections],
    shouldReopen: memory.shouldReopen,
  };
};
