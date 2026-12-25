import { chatCallPeople } from '@erxes/core-db';
import { lt } from 'drizzle-orm';
import { z } from 'zod';
import { defineJob, enqueueJob } from '~/modules/jobs/jobs';
import { CHAT_CALL_CLOSE_QUEUE, CHAT_CALL_QUEUE } from '../names';
import { lockLiveCall, movePeople, RING_MS, settleCall, SILENT_MS } from './callRows';
import { callsEnabled, closeMeeting } from './realtime';

const CHECK_EVERY_MS = 60_000;

/** Runs when a call stops ringing, then each minute until it ends. */
export const chatCallJob = defineJob({
  queue: CHAT_CALL_QUEUE,
  payload: z.object({ callId: z.string(), round: z.int() }),
  atomic: true,
  concurrency: 5,
  async handle({ orgId, payload: { callId, round } }, tx) {
    const call = await lockLiveCall(tx, callId);

    if (!call) return;

    const now = Date.now();

    if (now - call.createdAt.getTime() >= RING_MS)
      await movePeople(tx, callId, 'ringing', 'missed');

    await movePeople(
      tx,
      callId,
      'joined',
      'left',
      lt(chatCallPeople.seenAt, new Date(now - SILENT_MS)),
    );

    if (await settleCall(tx, call))
      await enqueueJob(tx, {
        orgId,
        queue: CHAT_CALL_QUEUE,
        payload: { callId, round: round + 1 },
        runAt: new Date(now + CHECK_EVERY_MS),
        // This job holds the last round's key until it is done.
        dedupeKey: `${CHAT_CALL_QUEUE}:${callId}:${round + 1}`,
      });
  },
});

export const closeMeetingJob = defineJob({
  queue: CHAT_CALL_CLOSE_QUEUE,
  payload: z.object({ meetingId: z.string() }),
  async handle({ payload }) {
    if (callsEnabled()) await closeMeeting(payload.meetingId);
  },
});
