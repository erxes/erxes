import { z } from 'zod';
import { defineJob } from '~/modules/jobs/jobs';
import { ESCALATION_QUEUE } from '../names';
import { expireEscalation } from './escalations.service';

export const escalationExpiryJob = defineJob({
  queue: ESCALATION_QUEUE,
  payload: z.object({ escalationId: z.string() }),
  atomic: true,
  async handle({ payload }, tx) {
    await expireEscalation(tx, payload.escalationId);
  },
});
