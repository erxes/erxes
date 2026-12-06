import { caller, type Db } from '@erxes/core-db';
import { fail } from '~/http/errors';
import { can } from '~/http/access';
import {
  clearMemories,
  listMemories,
  type MemoryChange,
  namedMemory,
  removeMemory,
  saveMemory,
} from '~/modules/agents/memory/memory.service';
import {
  ORG_SKILLS,
  ownerOfSkill,
  removeSkill,
  type SkillChange,
  type SkillOwner,
  saveSkill,
  skillCatalogOf,
} from '~/modules/agents/skills/skills.service';
import { memoryOn } from './appearance.service';

const MANAGE = 'assistant.manage';

export const canManageOrgSkills = (member: Parameters<typeof can>[0]) => can(member, MANAGE);

const me = () => {
  const member = caller('user');

  return {
    member,
    owner: { ownerKind: 'member' as const, ownerId: member.userId },
    canManageOrg: canManageOrgSkills(member),
  };
};

const refuseOrg = (canManageOrg: boolean) => {
  if (!canManageOrg) {
    throw fail('NOT_ALLOWED', 'Workspace skills need the assistant.manage permission', {
      permission: MANAGE,
    });
  }
};

export const myMemories = async (client: Db) => {
  const { owner, member } = me();

  return {
    enabled: await memoryOn(client, member.userId),
    data: await listMemories(client, owner),
  };
};

export const saveMyMemory = async (client: Db, change: MemoryChange) => {
  const row = await saveMemory(client, { ...me().owner, customerId: null }, change, 'member');

  return namedMemory(client, row.id);
};

export const removeMyMemory = (client: Db, id: string) => removeMemory(client, me().owner, id);

export const clearMyMemories = (client: Db) => clearMemories(client, me().owner);

export const mySkills = async (client: Db) => {
  const { owner, canManageOrg } = me();
  const { own, ...rest } = await skillCatalogOf(client, owner);

  return { ...rest, personal: own, canManageOrg };
};

export const saveMySkill = (
  client: Db,
  { scope, ...change }: SkillChange & { scope: 'member' | 'org' },
) => {
  const { owner, canManageOrg } = me();

  if (scope === 'org') refuseOrg(canManageOrg);

  return saveSkill(client, scope === 'org' ? ORG_SKILLS : owner, change, 'member');
};

export const removeMySkill = async (client: Db, id: string) => {
  const { owner, canManageOrg } = me();
  const found = await ownerOfSkill(client, id);
  const org = found?.ownerKind === 'org';

  if (org) refuseOrg(canManageOrg);

  const from: SkillOwner = org ? ORG_SKILLS : owner;

  return removeSkill(client, from, id);
};
