import type { InputSubmissionDraft, UserInput } from '@earendil-works/pi-durable';
import { assistantThreads, type Db, enterScope, newId, withOrg } from '@erxes/core-db';
import { fail } from '~/http/errors';
import { logger } from '~/logger';
import { askAgentRun } from '~/modules/agents/agentRun';
import { stopAgent, whenFree } from '~/modules/agents/host';
import { employeeLink } from '~/modules/agents/links';
import { agentNamed } from '~/modules/agents/names';
import { refuseOverLimit } from '~/modules/agents/usage';
import { modelKey, withServedModel } from './connections.service';
import { ASSISTANT_AGENT } from './names';
import { agentCaller, teamAgentOf } from './teamAgent';
import { initialThinkingLevel } from './thinkingEffort';
import { noteMessage } from './threadMembers.service';
import { madeArtifacts } from './tools/createArtifact';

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
    content: UserInput;
    entry: InputSubmissionDraft['entry'];
    /** Sent while the thread's reply is being written: joins it (`steer`) instead of waiting. */
    whenBusy?: 'steer';
    check?: (tx: Db) => Promise<unknown>;
    threadId?: string | undefined;
    background?: boolean;
    /** The member sends it in a chat the team shares, which counts it as theirs. */
    fromMember?: boolean;
    /** Aborts when whoever waits for the answer is stopped: the reply stops too. */
    signal?: AbortSignal | undefined;
    /** Whether the member stopped it before it could begin. */
    stopped?: () => Promise<boolean>;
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
      });

    if (task.fromMember) await noteMessage(tx, threadId, memberId);
  });

  const stop = () => stopReply(orgId, threadId);

  task.signal?.addEventListener('abort', stop, { once: true });

  const assistantAgent = agentNamed(ASSISTANT_AGENT);
  const scope = { orgId, key: threadId };

  const isStopped = async () => task.signal?.aborted === true || (await task.stopped?.()) === true;

  const ask = () =>
    askAgentRun(
      assistantAgent,
      scope,
      {
        type: 'input',
        content: task.content,
        entry: task.entry,
        ...(task.whenBusy ? { whenBusy: task.whenBusy } : {}),
      },
      {
        model: { provider: key.provider, modelId: key.model },
        thinkingLevel: initialThinkingLevel(key.provider, key.model, 'autonomous'),
      },
      isStopped,
    );

  const { reply, run, answeredBy } = await whenFree(assistantAgent, scope, ask).finally(() =>
    task.signal?.removeEventListener('abort', stop),
  );

  return {
    answer: reply.answer,
    artifacts: madeArtifacts(run),
    answeredBy,
    threadId,
    employeeId: agent?.id ?? null,
    permissions: assistant.permissions,
    link: agent
      ? employeeLink(agent.id, { thread: threadId })
      : `/assistant?thread=${encodeURIComponent(threadId)}`,
  };
};
