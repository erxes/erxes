import { agentEscalations, type Db, requestOrgId } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { notFound } from '~/http/errors';
import { onTimeline } from '~/modules/activities/timelineAccess';
import { unscoped } from '~/orpc';
import { decideEscalation, escalateWork } from './escalations.service';
import { answerWork, getWork, stopWork, workTarget } from './works.service';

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
  get: unscoped.assistantWorks.get.handler(({ input }) =>
    onTimeline(recordOf(input), (tx) => getWork(tx, input)),
  ),
  answer: unscoped.assistantWorks.answer.handler(({ input }) =>
    onTimeline(
      (tx) => workTarget(tx, input.id),
      (tx) => answerWork(tx, requestOrgId(), input.id, input.option),
    ),
  ),
  stop: unscoped.assistantWorks.stop.handler(({ input }) =>
    onTimeline(recordOf(input), (tx) => stopWork(tx, input)),
  ),
  escalate: unscoped.assistantWorks.escalate.handler(({ input }) =>
    onTimeline(
      (tx) => workTarget(tx, input.id),
      (tx) => escalateWork(tx, requestOrgId(), input.id),
    ),
  ),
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
