import type { SkillInput } from '@erxes/core-contract/agentMemory';
import { SKILLS_MAX } from '@erxes/core-contract/agentMemory';
import { agentSkills, type Db, newId } from '@erxes/core-db';
import type { SKILL_AUTHORS, SKILL_OWNER_KINDS } from '@erxes/core-db/assistantEnums';
import type { z } from 'zod';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { oneRow } from '~/lib/rows';
import { installedPlugins } from '~/modules/apiTools/plugins';
import { BUILT_IN_SKILLS, pluginSkills, type Skill } from './builtIn';

export interface SkillOwner {
  ownerKind: (typeof SKILL_OWNER_KINDS)[number];
  ownerId: string;
}

export const ORG_SKILLS: SkillOwner = { ownerKind: 'org', ownerId: '' };

type Author = (typeof SKILL_AUTHORS)[number];

export type SkillChange = z.infer<typeof SkillInput>;

const ownedBy = ({ ownerKind, ownerId }: SkillOwner) =>
  and(eq(agentSkills.ownerKind, ownerKind), eq(agentSkills.ownerId, ownerId));

export const listSkills = (client: Db, owner: SkillOwner) =>
  client.select().from(agentSkills).where(ownedBy(owner)).orderBy(asc(agentSkills.name));

export const skillNamed = async (client: Db, owner: SkillOwner, name: string) => {
  const [row] = await client
    .select()
    .from(agentSkills)
    .where(and(ownedBy(owner), eq(agentSkills.name, name)))
    .limit(1);

  return row ?? null;
};

const summaries = (skills: { name: string; description: string }[]) =>
  skills.map(({ name, description }) => ({ name, description }));

export const skillCatalogOf = async (
  client: Db,
  owner: SkillOwner,
  builtIn: Skill[] = BUILT_IN_SKILLS,
) => {
  const plugin = pluginSkills(await installedPlugins(client));

  return {
    own: await listSkills(client, owner),
    org: await listSkills(client, ORG_SKILLS),
    builtIn: summaries(builtIn),
    plugin: summaries(plugin),
  };
};

const refuseFixedName = async (client: Db, name: string) => {
  const fixed = [...BUILT_IN_SKILLS, ...pluginSkills(await installedPlugins(client))];

  if (fixed.some((skill) => skill.name === name)) {
    throw fail('TAKEN', `A built-in or plugin skill is named ${name}`, { field: 'name' });
  }
};

const refuseFull = async (client: Db, owner: SkillOwner, name: string) => {
  const [row] = await client
    .select({
      total: count(),
      same: sql<number>`count(*) filter (where ${agentSkills.name} = ${name})`.mapWith(Number),
    })
    .from(agentSkills)
    .where(ownedBy(owner));

  if (row && row.total >= SKILLS_MAX && row.same === 0) {
    throw fail('LIMIT_EXCEEDED', `At most ${SKILLS_MAX} skills: remove one first`);
  }
};

const updateSkill = async (
  client: Db,
  owner: SkillOwner,
  id: string,
  change: Omit<SkillChange, 'skillId'> & { author: Author },
) => {
  const [clash] = await client
    .select({ id: agentSkills.id })
    .from(agentSkills)
    .where(and(ownedBy(owner), eq(agentSkills.name, change.name)))
    .limit(1);

  if (clash && clash.id !== id) {
    throw fail('TAKEN', `Another skill is named ${change.name}`, { field: 'name' });
  }

  const [row] = await client
    .update(agentSkills)
    .set({ ...change, updatedAt: sql`now()` })
    .where(and(eq(agentSkills.id, id), ownedBy(owner)))
    .returning();

  if (!row) throw notFound('Skill');

  return row;
};

export const saveSkill = async (
  client: Db,
  owner: SkillOwner,
  { skillId, ...input }: SkillChange,
  author: Author,
) => {
  await refuseFixedName(client, input.name);

  const change = { ...input, author };

  if (skillId) return updateSkill(client, owner, skillId, change);

  await refuseFull(client, owner, input.name);

  const { orgId, ownerKind, ownerId, name } = agentSkills;

  return oneRow(
    await client
      .insert(agentSkills)
      .values({ id: newId(), ownerKind: owner.ownerKind, ownerId: owner.ownerId, ...change })
      .onConflictDoUpdate({
        target: [orgId, ownerKind, ownerId, name],
        set: { ...change, updatedAt: sql`now()` },
      })
      .returning(),
  );
};

export const removeSkill = async (client: Db, owner: SkillOwner, id: string) => {
  const removed = await client
    .delete(agentSkills)
    .where(and(eq(agentSkills.id, id), ownedBy(owner)))
    .returning({ id: agentSkills.id });

  if (!removed.length) throw notFound('Skill');

  return { ok: true as const };
};

export const removeSkillNamed = async (client: Db, owner: SkillOwner, name: string) => {
  const removed = await client
    .delete(agentSkills)
    .where(and(ownedBy(owner), eq(agentSkills.name, name)))
    .returning({ id: agentSkills.id });

  return removed.length > 0;
};

export const ownerOfSkill = async (client: Db, id: string) => {
  const [row] = await client
    .select({ ownerKind: agentSkills.ownerKind, ownerId: agentSkills.ownerId })
    .from(agentSkills)
    .where(eq(agentSkills.id, id))
    .limit(1);

  return row ?? null;
};

export const clearSkills = async (client: Db, owner: SkillOwner) => {
  await client.delete(agentSkills).where(ownedBy(owner));
};
