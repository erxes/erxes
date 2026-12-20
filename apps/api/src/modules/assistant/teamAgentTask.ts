import type { InputSubmissionDraft } from '@earendil-works/pi-durable';
import { assistantThreads, type Db, enterScope, newId, withOrg } from '@erxes/core-db';
import { fail } from '~/http/errors';
import { logger } from '~/logger';
import { askAgentRun } from '~/modules/agents/agentRun';
import { stopAgent } from '~/modules/agents/host';
import { employeeLink } from '~/modules/agents/links';
import { agentNamed } from '~/modules/agents/names';
import { refuseOverLimit } from '~/modules/agents/usage';
import { modelKey, withServedModel } from './connections.service';
import { ASSISTANT_AGENT } from './names';
import { agentCaller, teamAgentOf } from './teamAgent';
import { noteMessage } from './threadMembers.service';
import { madeArtifacts } from './tools/createArtifact';

type AssistantThreadPurpose = NonNullable<(typeof assistantThreads.$inferInsert)['purpose']>;

const log = logger.child({ component: 'assistant' });

const stopReply = (orgId: string, threadId: string) => {
  withOrg(orgId, (tx) =>
    stopAgent(tx, agentNamed(ASSISTANT_AGENT), { orgId, key: threadId }),
  ).catch((error: unknown) => {
    log.warn({ err: error, threadId }, 'assistant: could not stop an AI employee');
  });
};

export const askTeamAgent = async (
  orgId: string,
  memberId: string,
  task: {
    agentId: string;
    title: string;
    content: string;
    entry: InputSubmissionDraft['entry'];
    check?: (tx: Db) => Promise<unknown>;
    threadId?: string | undefined;
    background?: boolean;
    purpose?: AssistantThreadPurpose;
    chatChannelId?: string;
    chatRootMessageId?: string | null;
    /** The member sends it in a chat the team shares, which counts it as theirs. */
    fromMember?: boolean;
    /** Aborts when whoever waits for the answer is stopped: the reply stops too. */
    signal?: AbortSignal | undefined;
  },
) => {
  const assistant = await agentCaller(orgId, task.agentId, memberId);

  if (!assistant) throw fail('UNAUTHORIZED', 'The AI employee or its member is not active');

  const inScope = <T>(work: (tx: Db) => Promise<T>) =>
    enterScope(assistant, orgId, () => withOrg(orgId, work));

  const agent = (await inScope((tx) => teamAgentOf(tx, task.agentId)))?.agent;

  if (agent) await refuseOverLimit(orgId, { ...agent, inTeam: true });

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

  await withOrg(orgId, async (tx) => {
    if (!task.threadId)
      await tx.insert(assistantThreads).values({
        id: threadId,
        userId: memberId,
        actsAs: task.agentId,
        title: task.title,
        background: task.background ?? false,
        purpose: task.purpose,
        chatChannelId: task.chatChannelId,
        chatRootMessageId: task.chatRootMessageId,
      });

    if (task.fromMember) await noteMessage(tx, threadId, memberId);
  });

  const stop = () => stopReply(orgId, threadId);

  task.signal?.addEventListener('abort', stop, { once: true });

  const { reply, run } = await askAgentRun(
    agentNamed(ASSISTANT_AGENT),
    { orgId, key: threadId },
    { type: 'input', content: task.content, entry: task.entry },
    { model: { provider: key.provider, modelId: key.model }, thinkingLevel: 'off' },
  ).finally(() => task.signal?.removeEventListener('abort', stop));

  return {
    answer: reply.answer,
    artifacts: madeArtifacts(run),
    threadId,
    permissions: assistant.permissions,
    link: agent
      ? employeeLink(agent.id, { thread: threadId })
      : `/assistant?thread=${encodeURIComponent(threadId)}`,
  };
};
