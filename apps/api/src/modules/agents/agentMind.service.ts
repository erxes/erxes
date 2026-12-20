import type { Db } from '@erxes/core-db';
import { removeAgentFiles } from '~/modules/assistant/agentFiles.service';
import { refuseUnknownCustomer } from './agentChats.service';
import { agentOrThrow, removeAgent } from './agents.service';
import { TEAM_SKILLS } from './skills/builtIn';
import {
  clearMemories,
  listMemories,
  type MemoryChange,
  namedMemory,
  removeMemory,
  saveMemory,
} from './memory/memory.service';
import {
  clearSkills,
  removeSkill,
  type SkillChange,
  saveSkill,
  skillCatalogOf,
} from './skills/skills.service';

const ownerOf = (id: string) => ({ ownerKind: 'agent' as const, ownerId: id });

export const agentMemories = async (client: Db, id: string) => {
  await agentOrThrow(client, id);

  return { data: await listMemories(client, ownerOf(id)) };
};

export const saveAgentMemory = async (
  client: Db,
  id: string,
  { customerId, ...change }: MemoryChange & { customerId?: string | null | undefined },
) => {
  await agentOrThrow(client, id);

  if (typeof customerId === 'string') await refuseUnknownCustomer(client, customerId);

  const row = await saveMemory(client, { ...ownerOf(id), customerId }, change, 'member');

  return namedMemory(client, row.id);
};

export const removeAgentMemory = async (client: Db, id: string, memoryId: string) => {
  await agentOrThrow(client, id);

  return removeMemory(client, ownerOf(id), memoryId);
};

export const clearAgentMemories = async (client: Db, id: string) => {
  await agentOrThrow(client, id);

  return clearMemories(client, ownerOf(id));
};

export const agentSkillsOf = async (client: Db, id: string) => {
  const agent = await agentOrThrow(client, id);

  return skillCatalogOf(client, ownerOf(id), agent.inTeam ? TEAM_SKILLS : []);
};

export const saveAgentSkill = async (client: Db, id: string, change: SkillChange) => {
  await agentOrThrow(client, id);

  return saveSkill(client, ownerOf(id), change, 'member');
};

export const removeAgentSkill = async (client: Db, id: string, skillId: string) => {
  await agentOrThrow(client, id);

  return removeSkill(client, ownerOf(id), skillId);
};

export const removeAgentWithMind = async (client: Db, id: string) => {
  const { userId } = await agentOrThrow(client, id);
  const removed = await removeAgent(client, id);

  await clearMemories(client, ownerOf(id));
  await clearSkills(client, ownerOf(id));

  if (userId) await removeAgentFiles(client, userId);

  return removed;
};
