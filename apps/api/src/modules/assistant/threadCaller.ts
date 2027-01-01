import { assistantThreads, assistantWorks, type Caller, withOrg } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { memberOf } from '~/http/auth';
import { notFound } from '~/http/errors';
import type { AgentScope } from '~/modules/agents/agent';
import { agentCaller } from './teamAgent';
import { isShared, speakerOf } from './threadMembers.service';

/**
 * The thread and the member it acts for now (`speaker`): its own, the one who answered its work's
 * question, or in a chat the team shares the one whose message it answers.
 */
export const threadOf = ({ orgId, key }: AgentScope) =>
  withOrg(orgId, async (tx) => {
    const [thread] = await tx
      .select({
        userId: assistantThreads.userId,
        actsAs: assistantThreads.actsAs,
        background: assistantThreads.background,
        channelId: assistantThreads.channelId,
        workId: assistantWorks.id,
        worker: assistantWorks.answeredBy,
      })
      .from(assistantThreads)
      .leftJoin(assistantWorks, eq(assistantWorks.threadId, assistantThreads.id))
      .where(eq(assistantThreads.id, key))
      .limit(1);

    if (!thread) throw notFound('Thread');

    const sender = isShared(thread) ? await speakerOf(tx, key) : thread.worker;

    return { ...thread, speaker: sender ?? thread.userId };
  });

export type Thread = Awaited<ReturnType<typeof threadOf>>;

/** Who the thread's tools run as for a member: themselves, or the AI employee on their behalf. */
export const callerOf = (
  orgId: string,
  { actsAs, speaker }: Pick<Thread, 'actsAs' | 'speaker'>,
): Promise<Extract<Caller, { type: 'user' }> | null> =>
  actsAs ? agentCaller(orgId, actsAs, speaker) : memberOf(orgId, speaker);
