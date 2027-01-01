import type { AnswerWorkInput } from '@erxes/core-contract';
import { assistantChanges, assistantThreads, assistantWorks, type Db } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { assertTimelineAccess } from '~/modules/activities/timelineAccess';
import { assertAsks } from './works.service';

/**
 * The change an answer to a work decides on. Null when it is about none, or about one decided
 * already: then the work only has to go on, as when it could not the first time.
 */
export const changeAsked = async (
  tx: Db,
  { id, changeId }: Pick<AnswerWorkInput, 'id' | 'changeId'>,
) => {
  const [work] = await tx
    .select({
      recordType: assistantWorks.recordType,
      recordId: assistantWorks.recordId,
      question: assistantWorks.question,
      actsAs: assistantThreads.actsAs,
    })
    .from(assistantWorks)
    .innerJoin(assistantThreads, eq(assistantThreads.id, assistantWorks.threadId))
    .where(eq(assistantWorks.id, id));

  if (!work) throw notFound('Work');

  await assertTimelineAccess(tx, work.recordType, work.recordId);
  assertAsks(work.question, changeId);

  if (!changeId) return null;

  const [change] = await tx
    .select({ status: assistantChanges.status })
    .from(assistantChanges)
    .where(eq(assistantChanges.id, changeId));

  if (change?.status === 'approved')
    throw fail('NOT_ALLOWED', 'erxes is still doing this: try again in a moment');

  return change?.status === 'waiting' ? { id: changeId, actsAs: work.actsAs } : null;
};
