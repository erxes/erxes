import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { assistantThreads, type Db, notifications, runAs, system, withOrg } from '@erxes/core-db';
import { and, eq, isNull, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { logger } from '~/logger';
import type { startRun } from '~/modules/agents/agentRun';
import { defineJob } from '~/modules/jobs/jobs';
import { mine } from '~/modules/notifications/inbox.service';
import { notify } from '~/modules/notifications/notifications.service';
import { ownThread } from './threads.service';

const kind = 'core.assistant.reply';

/** Serialize with the reader so opening a thread during delivery never leaves a stale badge. */
export const replyJob = defineJob({
  queue: 'assistant.reply',
  payload: z.object({ threadId: z.string(), answer: z.int() }),
  atomic: true,
  async handle({ payload: { threadId, answer } }, tx) {
    const [thread] = await tx
      .select()
      .from(assistantThreads)
      .where(
        and(
          eq(assistantThreads.id, threadId),
          eq(assistantThreads.background, false),
          lt(assistantThreads.seenReply, answer),
        ),
      )
      .for('update');

    if (!thread) return;
    await runAs(system('Assistant finished a reply'), () =>
      notify(tx, {
        userIds: [thread.userId],
        kind,
        title: 'Your Assistant reply is ready',
        body: thread.title ?? undefined,
        link: '/assistant?thread=' + encodeURIComponent(thread.id),
        entityType: 'assistant_thread',
        entityId: thread.id,
        data: { answer },
        dedupeKey: `assistant-reply:${thread.id}:${answer}`,
      }),
    );
  },
});

/** The run continues after the HTTP response, even if the submitting client disconnects. */
export const alertWhenAnswered = (
  submission: Awaited<ReturnType<typeof startRun>>,
  thread: { orgId: string; id: string },
) => {
  const { orgId, id: threadId } = thread;
  void submission
    .wait(BACKGROUND_CONTEXT)
    .then(async (settled) => {
      if (settled.type !== 'input' || settled.status !== 'done') return;

      // Allow a focused client to acknowledge the committed answer before notifying any device.
      return withOrg(orgId, (tx) =>
        replyJob.enqueue(tx, {
          orgId,
          payload: { threadId, answer: settled.answer },
          runAt: new Date(Date.now() + 5000),
        }),
      );
    })
    .catch((error: unknown) =>
      logger.warn({ err: error, threadId }, 'Could not schedule an Assistant reply alert'),
    );
};

export const seenReply = async (tx: Db, id: string, answer: number) => {
  const updated = await tx
    .update(assistantThreads)
    .set({ seenReply: answer })
    .where(and(ownThread(), eq(assistantThreads.id, id), lt(assistantThreads.seenReply, answer)));

  if (updated.rowCount) {
    await tx
      .update(notifications)
      .set({ readAt: sql`now()` })
      .where(
        and(
          mine(),
          isNull(notifications.readAt),
          eq(notifications.kind, kind),
          eq(notifications.entityId, id),
          sql`(${notifications.data}->>'answer')::bigint <= ${answer}`,
        ),
      );
  }

  return { ok: true as const };
};
