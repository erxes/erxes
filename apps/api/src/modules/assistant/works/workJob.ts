import { assistantWorks, type Db, withOrg } from '@erxes/core-db';
import { PERMISSION_LACKING } from '@erxes/core-db/enums';
import { ORPCError } from '@orpc/server';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { assertTimelineAccess } from '~/modules/activities/timelineAccess';
import { AI_ANSWERS, defineJob } from '~/modules/jobs/jobs';
import { MEMBER_ENTRY, WORK_QUEUE } from '../names';
import { askTeamAgent } from '../teamAgentTask';
import { TurnPayload } from './turnPayload';
import { announce, moved, type WorkRow } from './works.service';

const Denied = z.object({ permission: z.string(), lacking: z.enum(PERMISSION_LACKING) });

const firstTurn = (work: WorkRow, note: string | undefined) =>
  `You were assigned the ${work.recordType} ${work.recordId}${work.recordName ? ` "${work.recordName}"` : ''}${work.link ? ` (${work.link})` : ''}. Work it through: look it up first. Show your plan with reportSteps and tick a step off only when a tool result showed it happened. When a step needs a person's decision or approval, call askTeam with 2 to 4 short options, and the permission a person needs to approve when only some roles may make that change; your turn then ends. When you can go no further, call finishWork and say honestly whether it is done, partly done or not done.${note ? `\n\nWhat is asked of you: ${note}` : ''}`;

type Outcome =
  | { answer: string; permissions: readonly string[] }
  | { error: ORPCError<string, unknown> };

const turn = (orgId: string, memberId: string, work: WorkRow, input: string): Promise<Outcome> =>
  askTeamAgent(orgId, memberId, {
    agentId: work.agentId,
    title: work.recordId,
    threadId: work.threadId,
    content: input,
    entry: { kind: MEMBER_ENTRY, data: [{ type: 'text', text: input }] },
    check: (tx) => assertTimelineAccess(tx, work.recordType, work.recordId),
  }).then(
    (done) => ({ answer: done.answer, permissions: done.permissions }),
    (error: unknown) => {
      if (error instanceof ORPCError) return { error };

      throw error;
    },
  );

const workOf = async (tx: Db, id: string) => {
  const [work] = await tx
    .select()
    .from(assistantWorks)
    .where(eq(assistantWorks.id, id))
    .for('update');

  return work;
};

/** The work is still on this turn: nobody sent it back or answered it since. */
const isOn = (work: WorkRow, turnId: string | undefined) => work.turnId === (turnId ?? null);

const FINISHED = ['done', 'partial', 'blocked'] as const;

const finished = (status: string): status is (typeof FINISHED)[number] =>
  FINISHED.some((each) => each === status);

const refused = (error: ORPCError<string, unknown>) => {
  const denied = Denied.safeParse(error.data).data ?? null;

  return { status: 'blocked' as const, result: denied ? null : error.message, denied };
};

const unsaid = (outcome: Outcome) =>
  'error' in outcome
    ? refused(outcome.error)
    : { status: 'partial' as const, result: outcome.answer, visibleWith: [...outcome.permissions] };

/**
 * A turn ended: it asked (needs_you, set by askTeam), said how it went (finishWork), stopped
 * talking without saying (partial: nothing proves it's done), or was refused.
 */
const settle = async (tx: Db, { workId: id, turnId }: TurnPayload, outcome: Outcome) => {
  const work = await workOf(tx, id);

  if (!work || !isOn(work, turnId)) return;

  const [row] =
    work.status === 'working'
      ? await tx
          .update(assistantWorks)
          .set({ ...unsaid(outcome), ...moved() })
          .where(eq(assistantWorks.id, id))
          .returning()
      : [work];

  if (row && finished(row.status)) await announce(tx, row, row.status);
};

export const workTurnJob = defineJob({
  queue: WORK_QUEUE,
  payload: TurnPayload,
  ...AI_ANSWERS,
  async handle({ orgId, payload }) {
    const work = await withOrg(orgId, (tx) => workOf(tx, payload.workId));

    if (work?.status !== 'working' || !isOn(work, payload.turnId)) return;

    const input = payload.input ?? firstTurn(work, payload.note);
    const outcome = await turn(orgId, payload.memberId, work, input);

    await withOrg(orgId, (tx) => settle(tx, payload, outcome));
  },
  async onDead({ payload }, _error, tx) {
    await tx
      .update(assistantWorks)
      .set({
        status: 'blocked',
        result: "It couldn't finish this time.",
        ...moved(),
      })
      .where(
        and(
          eq(assistantWorks.id, payload.workId),
          eq(assistantWorks.status, 'working'),
          payload.turnId
            ? eq(assistantWorks.turnId, payload.turnId)
            : isNull(assistantWorks.turnId),
        ),
      );
  },
});
