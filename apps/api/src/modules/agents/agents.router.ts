import { AgentFailed, type coreContract } from '@erxes/core-contract';
import { db, requestOrgId, withOrg } from '@erxes/core-db';
import type { InferContractRouterInputs } from '@orpc/contract';
import { sessionMember } from '~/modules/apiKeys/apiKeys.service';
import { audited, recordOf, scoped, unscoped } from '~/orpc';
import {
  agentDetails,
  agentOrThrow,
  createAgent,
  listAgents,
  notifyRun,
  updateAgent,
} from './agents.service';
import { madeAgentName } from './agent';
import { conversationsOf, openChat, restartConversation, tryKey } from './agentChats.service';
import {
  agentMemories,
  agentSkillsOf,
  clearAgentMemories,
  removeAgentMemory,
  removeAgentSkill,
  removeAgentWithMind,
  saveAgentMemory,
  saveAgentSkill,
} from './agentMind.service';
import { askAgent, startRun } from './agentRun';
import { removeAgent as removeConversation, storageKeyOf } from './host';
import { agentNamed } from './names';
import { conversationRuns, type RunUsage, whenUnanswered } from './runs';
import { busy } from './storage';
import { chargeTo, refuseOverLimit } from './usage';

type Submit = InferContractRouterInputs<typeof coreContract>['agents']['submit'];

/** A plugin's message into one conversation of an agent; the run goes on after this returns. */
const submitToAgent = async ({ id, key, customerId, text, requestId }: Submit) => {
  const orgId = requestOrgId();

  const { chat, row } = await withOrg(orgId, async (tx) => {
    const found = await agentOrThrow(tx, id);

    await refuseOverLimit(tx, found);

    return {
      row: found,
      chat: await openChat(tx, { agentId: id, key, customerId: customerId ?? null }),
    };
  });

  const scope = { orgId, key };
  const agent = agentNamed(madeAgentName(id));

  const submission = await startRun(agent, scope, {
    type: 'input',
    content: text,
    ...(requestId ? { requestId } : {}),
  }).catch(busy);

  // An answer reaches the plugin from the run (madeAgent); a run that ends without one, from here.
  const failed = async (reason: string, usage: RunUsage) => {
    await chargeTo(orgId, row)(usage);
    await notifyRun(
      orgId,
      'core.agent.failed',
      AgentFailed.parse({ agentId: id, plugin: chat.plugin, key, reason, usage }),
    );
  };

  whenUnanswered(submission, { orgId, storageKey: storageKeyOf(agent, key) }, failed);

  return { ok: true as const };
};

/**
 * A member tries an agent from its page: their own conversation with it, as the agent. The run
 * goes on outside the request's transaction, as a plugin's does, since its tools call out.
 */
const tryAgent = async (id: string, text: string, restart: boolean) => {
  const { userId } = sessionMember();
  const orgId = requestOrgId();
  const agent = agentNamed(madeAgentName(id));
  const scope = { orgId, key: tryKey(userId) };

  const row = await withOrg(orgId, async (tx) => {
    const found = await agentOrThrow(tx, id);

    await refuseOverLimit(tx, found);

    if (restart) await removeConversation(tx, agent, scope);

    return found;
  });

  return askAgent(
    agent,
    scope,
    { type: 'input', content: text },
    undefined,
    chargeTo(orgId, row),
  ).catch(busy);
};

/** The runs of the conversations the caller may read, read outside a transaction. */
const runsOf = async (id: string, key: string | undefined) => {
  const orgId = requestOrgId();
  const conversations = await withOrg(orgId, (tx) => conversationsOf(tx, id, key));
  const agent = agentNamed(madeAgentName(id));

  const read = await Promise.all(
    conversations.map(async (conversation) => ({
      ...conversation,
      runs: await conversationRuns(orgId, storageKeyOf(agent, conversation.key)),
    })),
  );

  return { data: key ? read : read.filter((conversation) => conversation.runs.length) };
};

export const agentsRouter = {
  list: scoped.agents.list.handler(() => listAgents(db())),
  get: scoped.agents.get.handler(({ input }) => agentDetails(db(), input.id)),
  create: scoped.agents.create.handler(({ input }) => createAgent(db(), input)),
  update: scoped.agents.update.handler(({ input: { id, ...input } }) =>
    updateAgent(db(), id, input),
  ),
  remove: scoped.agents.remove.handler(({ input }) => removeAgentWithMind(db(), input.id)),
  try: unscoped.agents.try.handler(({ input }) => tryAgent(input.id, input.text, input.restart)),
  runs: unscoped.agents.runs.handler(({ input }) => runsOf(input.id, input.key)),
  restart: scoped.agents.restart.handler(({ input }) =>
    restartConversation(db(), input.id, input.key),
  ),
  submit: unscoped.agents.submit.handler(({ input }) => submitToAgent(input)),
  memories: scoped.agents.memories.handler(({ input }) => agentMemories(db(), input.id)),
  saveMemory: scoped.agents.saveMemory.handler(({ input: { id, ...change } }) =>
    audited(
      (tx) => saveAgentMemory(tx, id, change),
      (row) => recordOf('agent', 'memory_saved', id, { label: row.key }),
    ),
  ),
  removeMemory: scoped.agents.removeMemory.handler(({ input }) =>
    audited(
      (tx) => removeAgentMemory(tx, input.id, input.memoryId),
      () => recordOf('agent', 'memory_removed', input.id),
    ),
  ),
  clearMemories: scoped.agents.clearMemories.handler(({ input }) =>
    audited(
      (tx) => clearAgentMemories(tx, input.id),
      () => recordOf('agent', 'memories_cleared', input.id),
    ),
  ),
  skills: scoped.agents.skills.handler(({ input }) => agentSkillsOf(db(), input.id)),
  saveSkill: scoped.agents.saveSkill.handler(({ input: { id, ...change } }) =>
    audited(
      (tx) => saveAgentSkill(tx, id, change),
      (row) => recordOf('agent', 'skill_saved', id, { label: row.name }),
    ),
  ),
  removeSkill: scoped.agents.removeSkill.handler(({ input }) =>
    audited(
      (tx) => removeAgentSkill(tx, input.id, input.skillId),
      () => recordOf('agent', 'skill_removed', input.id),
    ),
  ),
};
