import {
  assistantThreads,
  type Db,
  notifications,
  runAs,
  schema,
  system,
  withSystem,
} from '@erxes/core-db';
import { and, eq, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '~/modules/agents/durable/database';
import { SubmissionText } from '~/modules/agents/durable/records';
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

/** Clear the durable marker only in the transaction that creates its job. A crashed
 * process or queue outage leaves it available to the next dispatch. */
export const dispatchReplies = async (tx: Pick<Tx, 'select' | 'update' | 'execute'>) => {
  const { agentSubmissions: submissions } = schema;

  const pending = await tx
    .select()
    .from(submissions)
    .where(isNotNull(submissions.replyDueAt))
    .orderBy(submissions.replyDueAt)
    .limit(200)
    .for('update', { skipLocked: true });

  if (!pending.length) return;
  await replyJob.enqueueAll(
    tx,
    pending.map((row) => {
      const threadId = row.storageKey.split(':').at(-1);
      const value = SubmissionText.parse(row.record);

      if (!threadId || !row.replyDueAt || value.type !== 'input' || value.status !== 'done')
        throw new Error('Invalid pending Assistant reply');

      return {
        orgId: row.orgId,
        payload: { threadId, answer: value.answer },
        runAt: row.replyDueAt,
      };
    }),
  );

  const keys = pending.map((row) => sql`(${row.storageKey}, ${row.id})`);
  await tx
    .update(submissions)
    .set({ replyDueAt: null })
    .where(sql`(${submissions.storageKey}, ${submissions.id}) in (${sql.join(keys, sql`, `)})`);
};

export const recoverReplies = () => withSystem('Assistant reply recovery', dispatchReplies);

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
