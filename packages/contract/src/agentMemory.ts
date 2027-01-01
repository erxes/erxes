import { SKILL_SCOPES } from '@erxes/core-db/assistantEnums';
import { agentMemories, agentSkills } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { Id, isoDate } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';
import { MEMORY_CONTENT_MAX } from './memoryLimits';
import { SKILL_NAME } from './skillNames';

export const MEMORY_MAX = 100;

export const SKILLS_MAX = 50;

export const MEMORIES_LISTED_MAX = 1000;

export const MemoryKey = z
  .string()
  .trim()
  .regex(/^[a-z0-9][a-z0-9_-]{0,63}$/, 'lower case letters, digits, - and _');

export const MemoryContent = z.string().trim().min(1).max(MEMORY_CONTENT_MAX);

export const SkillName = z.string().trim().regex(SKILL_NAME, 'lower case letters, digits and -');

export const SkillDescription = z.string().trim().min(1).max(200);

export const SkillInstructions = z.string().trim().min(1).max(12_000);

export const AgentMemory = createSelectSchema(agentMemories, {
  id: Id,
  customerId: Id.nullable(),
  createdAt: isoDate,
  updatedAt: isoDate,
})
  .pick({
    id: true,
    customerId: true,
    key: true,
    content: true,
    source: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({ customerName: z.string().nullable() });

export type AgentMemory = z.infer<typeof AgentMemory>;

/** What an agent's remember and forget answer: the chat shows it as a row the member can undo. */
export const MemoryNote = z.object({
  ok: z.literal(true),
  /** The fact's id; null when it was forgotten. */
  id: Id.nullable(),
  key: MemoryKey,
  /** What it remembers now; null when it was forgotten. */
  content: MemoryContent.nullable(),
  /** What it remembered under the key before; null when that was nothing. */
  before: MemoryContent.nullable(),
});

export type MemoryNote = z.infer<typeof MemoryNote>;

export const AgentSkill = createSelectSchema(agentSkills, {
  id: Id,
  createdAt: isoDate,
  updatedAt: isoDate,
}).pick({
  id: true,
  ownerKind: true,
  name: true,
  description: true,
  instructions: true,
  author: true,
  createdAt: true,
  updatedAt: true,
});

export type AgentSkill = z.infer<typeof AgentSkill>;

export const SkillSummary = z.object({ name: z.string(), description: z.string() });

export type SkillSummary = z.infer<typeof SkillSummary>;

export const MemoryInput = z.object({
  memoryId: Id.optional(),
  key: MemoryKey.optional(),
  content: MemoryContent,
});

export const SkillInput = z.object({
  skillId: Id.optional(),
  name: SkillName,
  description: SkillDescription,
  instructions: SkillInstructions,
});

const Memories = z.object({ data: z.array(AgentMemory).max(MEMORIES_LISTED_MAX) });

const Ok = z.object({ ok: z.literal(true) });

const Skills = z.object({
  org: z.array(AgentSkill).max(SKILLS_MAX),
  builtIn: z.array(SkillSummary),
  plugin: z.array(SkillSummary),
});

const { LIMIT_EXCEEDED } = ERRORS;

const base = oc.errors(COMMON_ERRORS);

const limited = base.errors({ LIMIT_EXCEEDED });

const CAPS = `400 LIMIT_EXCEEDED past ${MEMORY_MAX} memories or ${SKILLS_MAX} skills`;

export const agentMemoryContract = {
  memories: base
    .route({
      method: 'GET',
      path: '/agents/{id}/memories',
      summary: "List an agent's memories",
      description:
        'What the agent remembers across conversations: general facts, and facts about one customer (customerId, customerName)',
    })
    .input(z.object({ id: Id }))
    .output(Memories),
  saveMemory: limited
    .route({
      method: 'PUT',
      path: '/agents/{id}/memories',
      summary: 'Save an agent memory',
      description: `Add a fact the agent remembers, or change one (memoryId). The key is made from the fact when left out; a fact with a key it already has replaces it. customerId keeps it to that customer's conversations. ${CAPS}`,
    })
    .input(MemoryInput.extend({ id: Id, customerId: Id.nullable().optional() }))
    .output(AgentMemory),
  removeMemory: base
    .route({
      method: 'DELETE',
      path: '/agents/{id}/memories/{memoryId}',
      summary: 'Delete an agent memory',
      description: 'The agent forgets one fact',
    })
    .input(z.object({ id: Id, memoryId: Id }))
    .output(Ok),
  clearMemories: base
    .route({
      method: 'DELETE',
      path: '/agents/{id}/memories',
      summary: "Clear an agent's memories",
      description: 'The agent forgets everything it remembered, about every customer too',
    })
    .input(z.object({ id: Id }))
    .output(Ok),
  skills: base
    .route({
      method: 'GET',
      path: '/agents/{id}/skills',
      summary: "List an agent's skills",
      description:
        "The agent's own skills, the organisation's, the built-in ones and those installed plugins add",
    })
    .input(z.object({ id: Id }))
    .output(Skills.extend({ own: z.array(AgentSkill).max(SKILLS_MAX) })),
  saveSkill: limited
    .route({
      method: 'PUT',
      path: '/agents/{id}/skills',
      summary: 'Save an agent skill',
      description: `Add a skill the agent loads for a kind of task, or change one (skillId). 409 TAKEN: a built-in or plugin skill has the name. ${CAPS}`,
    })
    .input(SkillInput.extend({ id: Id }))
    .output(AgentSkill),
  removeSkill: base
    .route({
      method: 'DELETE',
      path: '/agents/{id}/skills/{skillId}',
      summary: 'Delete an agent skill',
      description: "Delete one of the agent's own skills",
    })
    .input(z.object({ id: Id, skillId: Id }))
    .output(Ok),
};

export const assistantMemoryContract = {
  memories: base
    .route({
      method: 'GET',
      path: '/assistant/memories',
      summary: 'List my assistant memories',
      description: 'Whether your assistant remembers across chats, and what it remembers',
    })
    .output(Memories.extend({ enabled: z.boolean() })),
  setMemory: base
    .route({
      method: 'PATCH',
      path: '/assistant/memories/settings',
      summary: 'Turn assistant memory on or off',
      description: 'Off: your assistant neither reads nor saves memories; saved ones stay',
    })
    .input(z.object({ enabled: z.boolean() }))
    .output(z.object({ enabled: z.boolean() })),
  saveMemory: limited
    .route({
      method: 'PUT',
      path: '/assistant/memories',
      summary: 'Save an assistant memory',
      description: `Add a fact your assistant remembers, or change one (memoryId). The key is made from the fact when left out. ${CAPS}`,
    })
    .input(MemoryInput)
    .output(AgentMemory),
  removeMemory: base
    .route({
      method: 'DELETE',
      path: '/assistant/memories/{id}',
      summary: 'Delete an assistant memory',
      description: 'Your assistant forgets one fact',
    })
    .input(z.object({ id: Id }))
    .output(Ok),
  clearMemories: base
    .route({
      method: 'DELETE',
      path: '/assistant/memories',
      summary: 'Clear my assistant memories',
      description: 'Your assistant forgets everything it remembered',
    })
    .output(Ok),
  skills: base
    .route({
      method: 'GET',
      path: '/assistant/skills',
      summary: 'List my assistant skills',
      description:
        "Your own skills, the organisation's (canManageOrg: you may change them), the built-in ones and those installed plugins add",
    })
    .output(
      Skills.extend({ personal: z.array(AgentSkill).max(SKILLS_MAX), canManageOrg: z.boolean() }),
    ),
  saveSkill: limited
    .route({
      method: 'PUT',
      path: '/assistant/skills',
      summary: 'Save an assistant skill',
      description: `Add or change (skillId) a skill: your own (scope member) or the organisation's (scope org, 403 without assistant.manage). 409 TAKEN: a built-in or plugin skill has the name. ${CAPS}`,
    })
    .input(SkillInput.extend({ scope: z.enum(SKILL_SCOPES).default('member') }))
    .output(AgentSkill),
  removeSkill: base
    .route({
      method: 'DELETE',
      path: '/assistant/skills/{id}',
      summary: 'Delete an assistant skill',
      description:
        "Delete one of your own skills, or an organisation's skill (403 without assistant.manage)",
    })
    .input(z.object({ id: Id }))
    .output(Ok),
};
