import { assistantChanges, assistantThreads, assistantWorks, type Db } from '@erxes/core-db';
import { and, eq, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { assertTimelineAccess } from '~/modules/activities/timelineAccess';
import { decisionOf } from '../changes/approval';
import { settleChange } from '../changes/changes.service';

/**
 * The change a work's question asks to approve, for someone who sees its record. They answer the
 * one they saw: when the work asks something else by now, nothing is approved.
 */
export const changeAsked = async (tx: Db, workId: string, seenId: string | undefined) => {
  const [work] = await tx
    .select({
      recordType: assistantWorks.recordType,
      recordId: assistantWorks.recordId,
      changeId: assistantChanges.id,
      actsAs: assistantThreads.actsAs,
    })
    .from(assistantWorks)
    .innerJoin(assistantThreads, eq(assistantThreads.id, assistantWorks.threadId))
    .innerJoin(
      assistantChanges,
      and(
        eq(assistantChanges.id, sql`${assistantWorks.question} -> 'approval' ->> 'changeId'`),
        eq(assistantChanges.status, 'waiting'),
      ),
    )
    .where(eq(assistantWorks.id, workId));

  if (work) await assertTimelineAccess(tx, work.recordType, work.recordId);

  if (work?.changeId !== seenId)
    throw fail('NOT_ALLOWED', 'The AI employee asks something else by now: look again');

  if (!work) return null;

  return { id: work.changeId, actsAs: work.actsAs };
};

/** Decided before the answer lets the work go on, so its next turn reads what came of it. */
export const approveAsked = async (
  asked: Awaited<ReturnType<typeof changeAsked>>,
  answer: string,
) => {
  if (asked) await settleChange(asked, decisionOf(answer));
};
