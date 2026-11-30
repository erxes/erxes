import type { InputSubmissionDraft } from '@earendil-works/pi-durable';
import { assistantThreads, type Db, enterScope, newId, withOrg } from '@erxes/core-db';
import { fail } from '~/http/errors';
import { agentNamed, askAgent } from '~/modules/agents/host';
import { modelKey } from './connections.service';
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
  },
) => {
  const assistant = await agentCaller(orgId, task.agentId, memberId);

  if (!assistant) throw fail('UNAUTHORIZED', 'The agent or its member is not active');

  const key = await enterScope(assistant, orgId, () =>
    withOrg(orgId, async (tx) => {
      await task.check?.(tx);

      const found = await teamAgentOf(tx, task.agentId);

      return modelKey(tx, {
        provider: found?.agent.provider ?? undefined,
        model: found?.agent.model ?? undefined,
      });
    }),
  );

  const threadId = task.threadId ?? newId();

  if (!task.threadId)
    await withOrg(orgId, (tx) =>
      tx
        .insert(assistantThreads)
        .values({ id: threadId, userId: memberId, actsAs: task.agentId, title: task.title }),
    );

  const reply = await askAgent(
    agentNamed(ASSISTANT_AGENT),
    { orgId, key: threadId },
    { type: 'input', content: task.content, entry: task.entry },
    { model: { provider: key.provider, modelId: key.model }, thinkingLevel: 'off' },
  );

  return { answer: reply.answer, threadId, permissions: assistant.permissions };
};
