import { type Db, withOrg } from '@erxes/core-db';
import type { InstalledPlugin } from '~/modules/apiTools/plugins';
import { agentMemoryOn } from '~/modules/agents/agentMind';
import { memoryExtension } from '~/modules/agents/memory/memoryExtension';
import { BUILT_IN_SKILLS, pluginSkills } from '~/modules/agents/skills/builtIn';
import { skillsExtension } from '~/modules/agents/skills/skillsExtension';
import { memoryOn } from './appearance.service';

type MindOwner =
  | { kind: 'member'; userId: string }
  | { kind: 'agent'; agent: { id: string; memory: boolean } };

interface Self {
  orgId: string;
  owner: MindOwner;
  plugins: InstalledPlugin[];
  canWrite: boolean;
  canManageOrg: () => Promise<boolean>;
}

const memoryOf = async (tx: Db, orgId: string, owner: MindOwner) => {
  if (owner.kind === 'agent') {
    const { id, memory } = owner.agent;

    return {
      scope: { ownerKind: 'agent' as const, ownerId: id },
      enabled: memory,
      isEnabled: () => agentMemoryOn(orgId, id),
    };
  }

  const { userId } = owner;

  return {
    scope: { ownerKind: 'member' as const, ownerId: userId },
    enabled: await memoryOn(tx, userId),
    isEnabled: () => withOrg(orgId, (live) => memoryOn(live, userId)),
  };
};

export const assistantMind = async (tx: Db, self: Self) => {
  const { orgId, canWrite } = self;
  const { scope, enabled, isEnabled } = await memoryOf(tx, orgId, self.owner);

  const memory = memoryExtension({
    orgId,
    ...scope,
    customerId: null,
    enabled,
    canWrite,
    isEnabled,
  });

  const skills = skillsExtension({
    orgId,
    owner: scope,
    fixed: [...BUILT_IN_SKILLS, ...pluginSkills(self.plugins)],
    canWrite,
    canManageOrg: self.canManageOrg,
  });

  return {
    tools: [...skills.tools, ...memory.tools],
    sections: [...skills.sections, ...memory.sections],
    shouldReopen: memory.shouldReopen,
  };
};
