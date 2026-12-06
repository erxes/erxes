import type { Db } from '@erxes/core-db';
import type { InstalledPlugin } from '~/modules/apiTools/plugins';
import { memoryExtension } from '~/modules/agents/memory/memoryExtension';
import { BUILT_IN_SKILLS, pluginSkills } from '~/modules/agents/skills/builtIn';
import { skillsExtension } from '~/modules/agents/skills/skillsExtension';
import { memoryOn } from './appearance.service';

interface Self {
  orgId: string;
  userId: string;
  agent: { id: string; memory: boolean } | undefined;
  plugins: InstalledPlugin[];
}

export const assistantMind = async (tx: Db, self: Self) => {
  const owner = self.agent
    ? { ownerKind: 'agent' as const, ownerId: self.agent.id }
    : { ownerKind: 'member' as const, ownerId: self.userId };

  const memory = memoryExtension({
    orgId: self.orgId,
    ...owner,
    customerId: null,
    enabled: self.agent ? self.agent.memory : await memoryOn(tx, self.userId),
    canWrite: true,
  });

  const skills = skillsExtension({
    orgId: self.orgId,
    owner,
    fixed: [...BUILT_IN_SKILLS, ...pluginSkills(self.plugins)],
    canWrite: true,
  });

  return {
    tools: [...skills.tools, ...memory.tools],
    sections: [...skills.sections, ...memory.sections],
  };
};
