import { assistantWorks, caller, type Db } from '@erxes/core-db';
import { ASSISTANT_WORK_OPEN } from '@erxes/core-db/assistantEnums';
import { and, eq, inArray } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { nameOfAgent } from '~/modules/activities/noteMentions';
import { assertTimelineAccess } from '~/modules/activities/timelineAccess';
import { defineJob } from '~/modules/jobs/jobs';
import { WAKE_QUEUE } from '../names';
import { WakePayload } from './turnPayload';
import {
  announce,
  moved,
  nameOf,
  queueTurn,
  readNotices,
  viewOf,
  type WorkRow,
} from './works.service';

// The works a member gave, as their inbox: each waits there until they answer, accept, redo,
// dismiss or snooze it.

const ENDED = ['done', 'partial', 'blocked'] as const;

const hasEnded = ({ status }: WorkRow) => ENDED.some((each) => each === status);

/** A work the caller gave. */
const givenWork = async (tx: Db, id: string) => {
  const [work] = await tx
    .select()
    .from(assistantWorks)
    .where(and(eq(assistantWorks.id, id), eq(assistantWorks.askedBy, caller('user').userId)))
    .for('update');

  if (!work) throw notFound('Work');

  return work;
};

const notEnded = async (tx: Db, work: WorkRow) =>
  fail('NOT_ALLOWED', `${await nameOfAgent(tx, work.agentId)} has not ended this work`);

const change = async (tx: Db, work: WorkRow, set: Pick<WorkRow, 'reviewedAt' | 'snoozedUntil'>) => {
  const [row] = await tx
    .update(assistantWorks)
    .set(set)
    .where(eq(assistantWorks.id, work.id))
    .returning();

  await readNotices(tx, work);

  return viewOf(tx, row ?? work);
};

/** The member accepts how a work ended, or dismisses it. */
export const reviewWork = async (tx: Db, id: string) => {
  const work = await givenWork(tx, id);

  if (!hasEnded(work)) throw await notEnded(tx, work);

  return change(tx, work, { reviewedAt: new Date(), snoozedUntil: null });
};

export const snoozeWork = async (tx: Db, orgId: string, id: string, until: string) => {
  const runAt = new Date(until);

  if (runAt <= new Date()) {
    const message = 'Pick a time to come';

    throw fail('INVALID_INPUT', message, { issues: [{ path: ['until'], message }] });
  }

  const work = await givenWork(tx, id);

  await wakeJob.enqueueAt(tx, { orgId, payload: { workId: id }, dedupeKey: id, runAt });

  return change(tx, work, { reviewedAt: work.reviewedAt, snoozedUntil: runAt });
};

/** A snoozed work comes back, told of again; one that moved on meanwhile already did. */
export const wakeJob = defineJob({
  queue: WAKE_QUEUE,
  payload: WakePayload,
  atomic: true,
  async handle({ payload }, tx) {
    const [work] = await tx
      .select()
      .from(assistantWorks)
      .where(eq(assistantWorks.id, payload.workId))
      .for('update');

    if (!work?.snoozedUntil) return;

    await tx
      .update(assistantWorks)
      .set({ snoozedUntil: null })
      .where(eq(assistantWorks.id, work.id));

    if (work.status !== 'working' && work.status !== 'stopped')
      await announce(tx, work, work.status);
  },
});

/** The next turn of a work that ended; false when its record has another open. */
export const goOn = async (
  tx: Db,
  orgId: string,
  work: WorkRow,
  next: { memberId: string; input: string },
) => {
  const [open] = await tx
    .select({ id: assistantWorks.id })
    .from(assistantWorks)
    .where(
      and(
        eq(assistantWorks.recordType, work.recordType),
        eq(assistantWorks.recordId, work.recordId),
        inArray(assistantWorks.status, [...ASSISTANT_WORK_OPEN]),
      ),
    );

  if (open) return false;

  await tx
    .update(assistantWorks)
    .set({ status: 'working', result: null, denied: null, visibleWith: null, ...moved() })
    .where(eq(assistantWorks.id, work.id));
  await queueTurn(tx, orgId, { workId: work.id, ...next });

  return true;
};

const AGAIN = 'Look at the record as it is now, then finish what is left.';

/** The member sends a work that ended back, with what to do differently. */
export const redoWork = async (tx: Db, orgId: string, id: string, note: string | undefined) => {
  const work = await givenWork(tx, id);

  await assertTimelineAccess(tx, work.recordType, work.recordId);

  if (!hasEnded(work)) throw await notEnded(tx, work);

  const memberId = caller('user').userId;
  const who = await nameOf(tx, memberId);
  const input = `${who} sent this back to you: ${note ?? 'try it again'}. ${AGAIN}`;

  if (!(await goOn(tx, orgId, work, { memberId, input })))
    throw fail('NOT_ALLOWED', 'This record already has work going on');

  await readNotices(tx, work);

  return viewOf(tx, await givenWork(tx, id));
};
