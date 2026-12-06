import type { InputSubmissionDraft } from '@earendil-works/pi-durable';
import { assistantThreads, type Db, enterScope, newId, withOrg } from '@erxes/core-db';
import { fail } from '~/http/errors';
import { askAgent } from '~/modules/agents/agentRun';
import { agentNamed } from '~/modules/agents/names';
import { countUsage, overLimit } from '~/modules/agents/usage';
import { modelKey, withServedModel } from './connections.service';
import { ASSISTANT_AGENT } from './names';
import { agentCaller, teamAgentOf } from './teamAgent';

export const askTeamAgent = async (
  orgId: string,
  memberId: string,
  task: {
    agentId: string;
    title: string;
    content: string;
    entry: InputSubmissionDraft['entry'];
    check?: (tx: Db) => Promise<unknown>;
    threadId?: string;
    background?: boolean;
  },
) => {
  const assistant = await agentCaller(orgId, task.agentId, memberId);

  if (!assistant) throw fail('UNAUTHORIZED', 'The AI employee or its member is not active');

  const inScope = <T>(work: (tx: Db) => Promise<T>) =>
    enterScope(assistant, orgId, () => withOrg(orgId, work));

  const agent = await inScope(async (tx) => {
    const found = await teamAgentOf(tx, task.agentId);

    return found && { ...found.agent, over: await overLimit(tx, found.agent) };
  });

  if (agent?.over) throw fail('LIMIT_EXCEEDED', `${agent.name} reached its monthly token limit`);

  const key = await withServedModel(
    await inScope(async (tx) => {
      await task.check?.(tx);

      return modelKey(tx, {
        provider: agent?.provider ?? undefined,
        model: agent?.model ?? undefined,
      });
    }),
  );

  const threadId = task.threadId ?? newId();

  if (!task.threadId)
    await withOrg(orgId, (tx) =>
      tx.insert(assistantThreads).values({
        id: threadId,
        userId: memberId,
        actsAs: task.agentId,
        title: task.title,
        background: task.background ?? false,
      }),
    );

  const reply = await askAgent(
    agentNamed(ASSISTANT_AGENT),
    { orgId, key: threadId },
    { type: 'input', content: task.content, entry: task.entry },
    { model: { provider: key.provider, modelId: key.model }, thinkingLevel: 'off' },
    async (usage) => agent && withOrg(orgId, (tx) => countUsage(tx, agent.id, usage)),
  );

  return { answer: reply.answer, threadId, permissions: assistant.permissions };
};
