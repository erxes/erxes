import { assistantThreads, type Db, notifications, runAs, system } from '@erxes/core-db';
import { and, eq, isNull, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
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

export const seenReply = async (tx: Db, id: string, answer: number) => {
  const updated = await tx
    .update(assistantThreads)
    .set({ seenReply: sql`greatest(${assistantThreads.seenReply}, ${answer})` })
    .where(and(ownThread(), eq(assistantThreads.id, id)));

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
