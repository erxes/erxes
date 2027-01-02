import { agentEscalations, type Db, db, requestOrgId, withOrg } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { notFound } from '~/http/errors';
import { onTimeline, readersOf } from '~/modules/activities/timelineAccess';
import { scoped, unscoped } from '~/orpc';
import { decisionOf } from '../changes/approval';
import { settleChange } from '../changes/changes.service';
import { decideEscalation, escalateWork, recordReaders } from './escalations.service';
import { giveWork } from './assignment.service';
import { changeAsked } from './workApproval';
import { redoWork, reviewWork, snoozeWork } from './workInbox.service';
import { answerWork, getWork, listGivenWorks, stopWork, workTarget } from './works.service';

const workOfEscalation = (id: string) => async (tx: Db) => {
  const [row] = await tx
    .select({ workId: agentEscalations.workId })
    .from(agentEscalations)
    .where(eq(agentEscalations.id, id));

  if (!row) throw notFound('Request');

  return workTarget(tx, row.workId);
};

const recordOf = (input: { recordType: string; recordId: string }) => async () => ({
  targetType: input.recordType,
  targetId: input.recordId,
});

export const assistantWorksRouter = {
  given: scoped.assistantWorks.given.handler(({ input }) => listGivenWorks(db(), input)),
  give: unscoped.assistantWorks.give.handler(({ input }) =>
    onTimeline(recordOf(input), (tx) => giveWork(tx, requestOrgId(), input)),
  ),
  get: unscoped.assistantWorks.get.handler(({ input }) =>
    onTimeline(recordOf(input), (tx) => getWork(tx, input)),
  ),
  answer: unscoped.assistantWorks.answer.handler(async ({ input }) => {
    const target = (tx: Db) => workTarget(tx, input.id);

    const asked = await onTimeline(target, (tx) => changeAsked(tx, input));

    // Decided before the answer lets the work go on, so its next turn reads what came of it.
    if (asked) await settleChange(asked, decisionOf(input.option));

    return onTimeline(target, (tx) => answerWork(tx, requestOrgId(), input));
  }),
  review: scoped.assistantWorks.review.handler(({ input }) => reviewWork(db(), input.id)),
  snooze: scoped.assistantWorks.snooze.handler(({ input }) =>
    snoozeWork(db(), requestOrgId(), input.id, input.until),
  ),
  redo: unscoped.assistantWorks.redo.handler(({ input }) =>
    onTimeline(
      (tx) => workTarget(tx, input.id),
      (tx) => redoWork(tx, requestOrgId(), input.id, input.note),
    ),
  ),
  stop: unscoped.assistantWorks.stop.handler(({ input }) =>
    onTimeline(recordOf(input), (tx) => stopWork(tx, input)),
  ),
  escalate: unscoped.assistantWorks.escalate.handler(async ({ input }) => {
    const orgId = requestOrgId();
    const ask = await withOrg(orgId, (tx) => recordReaders(tx, input.id));
    const readers = ask ? new Set(await readersOf(orgId, ask)) : null;

    return onTimeline(
      (tx) => workTarget(tx, input.id),
      (tx) => escalateWork(tx, orgId, input.id, readers),
    );
  }),
  share: unscoped.assistantWorks.share.handler(({ input }) =>
    onTimeline(workOfEscalation(input.id), (tx) =>
      decideEscalation(tx, requestOrgId(), input.id, { status: 'shared', sharedText: input.text }),
    ),
  ),
  decline: unscoped.assistantWorks.decline.handler(({ input }) =>
    onTimeline(workOfEscalation(input.id), (tx) =>
      decideEscalation(tx, requestOrgId(), input.id, { status: 'declined', note: input.note }),
    ),
  ),
};
