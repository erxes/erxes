import { requestOrgId } from '@erxes/core-db';
import { onTimeline } from '~/modules/activities/timelineAccess';
import { unscoped } from '~/orpc';
import { answerWork, getWork, stopWork, workTarget } from './works.service';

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
};
