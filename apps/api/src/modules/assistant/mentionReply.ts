import { activities, type Db, enterScope, notes, users, withOrg } from '@erxes/core-db';
import { ORPCError } from '@orpc/server';
import { and, eq, isNull } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { PERMISSION_LACKING } from '@erxes/core-db/enums';
import { z } from 'zod';
import { insertNote } from '~/modules/activities/activities.service';
import { assertTimelineAccess } from '~/modules/activities/timelineAccess';
import { defineJob } from '~/modules/jobs/jobs';
import { MEMBER_ENTRY, MENTION_QUEUE } from './names';
import { askTeamAgent } from './teamAgentTask';

const Payload = z.object({ noteId: z.string(), askerId: z.string(), agentId: z.string() });

type Asked = NonNullable<Awaited<ReturnType<typeof unanswered>>>;

const unanswered = async (tx: Db, noteId: string, agentId: string) => {
  const replies = alias(notes, 'replies');

  const [row] = await tx
    .select({
      id: notes.id,
      body: notes.body,
      targetType: activities.targetType,
      targetId: activities.targetId,
      agentId: users.id,
    })
    .from(notes)
    .innerJoin(activities, eq(activities.id, notes.id))
    .innerJoin(
      users,
      and(eq(users.id, agentId), eq(users.kind, 'agent'), eq(users.status, 'active')),
    )
    .leftJoin(replies, eq(replies.replyTo, notes.id))
    .where(and(eq(notes.id, noteId), isNull(replies.id)))
    .limit(1);

  return row;
};

const task = (note: Asked) =>
  `A teammate mentioned you in a note on the ${note.targetType} ${note.targetId}. Your answer is posted under their note, on the same timeline. Answer in plain text: no interface blocks, forms or questions, nobody answers back. Look the record up first when the note is about it.\n\n${note.body}`;

type Reply = Pick<Parameters<typeof insertNote>[1], 'body' | 'visibleWith' | 'denied'>;

const reply = (tx: Db, orgId: string, note: Asked, askerId: string, answer: Reply) =>
  enterScope(
    { type: 'user', userId: note.agentId, role: 'member', permissions: [], assistant: 'org' },
    orgId,
    () =>
      insertNote(tx, {
        ...answer,
        targetType: note.targetType,
        targetId: note.targetId,
        mentions: [askerId],
        fileIds: [],
        replyTo: note.id,
      }),
  );

const Denied = z.object({ permission: z.string(), lacking: z.enum(PERMISSION_LACKING) });

const answer = (orgId: string, askerId: string, note: Asked): Promise<Reply> =>
  askTeamAgent(orgId, askerId, {
    agentId: note.agentId,
    title: note.body.slice(0, 80),
    background: true,
    purpose: 'note',
    content: task(note),
    entry: { kind: MEMBER_ENTRY, data: [{ type: 'text', text: note.body }] },
    check: (tx) => assertTimelineAccess(tx, note.targetType, note.targetId),
  }).then(
    (done) => ({ body: done.answer, visibleWith: [...done.permissions] }),
    (error: unknown) => {
      if (error instanceof ORPCError)
        return { body: error.message, denied: Denied.safeParse(error.data).data };

      throw error;
    },
  );

export const mentionReplyJob = defineJob({
  queue: MENTION_QUEUE,
  payload: Payload,
  retry: { attempts: 1 },
  timeoutSeconds: 600,
  async handle({ orgId, payload }) {
    const note = await withOrg(orgId, (tx) => unanswered(tx, payload.noteId, payload.agentId));

    if (!note) return;

    const answered = await answer(orgId, payload.askerId, note);

    await withOrg(orgId, (tx) => reply(tx, orgId, note, payload.askerId, answered));
  },
  async onDead({ orgId, payload }, _error, tx) {
    const note = await unanswered(tx, payload.noteId, payload.agentId);

    if (note)
      await reply(tx, orgId, note, payload.askerId, {
        body: "I couldn't answer this time. Mention me in a new note to try again.",
      });
  },
});
