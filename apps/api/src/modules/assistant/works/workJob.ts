import { assistantWorks, type Db, withOrg } from '@erxes/core-db';
import { PERMISSION_LACKING } from '@erxes/core-db/enums';
import { ORPCError } from '@orpc/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { assertTimelineAccess } from '~/modules/activities/timelineAccess';
import { defineJob } from '~/modules/jobs/jobs';
import { MEMBER_ENTRY, WORK_QUEUE } from '../names';
import { askTeamAgent } from '../teamAgentTask';
import { TurnPayload } from './turnPayload';
import { announce, type WorkRow } from './works.service';

const Denied = z.object({ permission: z.string(), lacking: z.enum(PERMISSION_LACKING) });

const firstTurn = (work: WorkRow) =>
  `You were assigned the ${work.recordType} ${work.recordId}${work.recordName ? ` "${work.recordName}"` : ''}${work.link ? ` (${work.link})` : ''}. Work it through: look it up first. Show your plan with reportSteps and tick steps off as you go. When a step needs a person's decision or approval, call askTeam with 2 to 4 short options, and the permission a person needs to approve when only some roles may make that change; your turn then ends. When you finish, reply with a short summary of what you did.`;

type Outcome =
  | { answer: string; permissions: readonly string[] }
  | { error: ORPCError<string, unknown> };

const turn = (orgId: string, memberId: string, work: WorkRow, input?: string): Promise<Outcome> =>
  askTeamAgent(orgId, memberId, {
    agentId: work.agentId,
    title: work.recordId,
    threadId: work.threadId,
    content: input ?? firstTurn(work),
    entry: { kind: MEMBER_ENTRY, data: [{ type: 'text', text: input ?? firstTurn(work) }] },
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

/** A turn ended: it asked (needs_you, set by askTeam), finished, or was refused. */
const settle = async (tx: Db, id: string, outcome: Outcome) => {
  const work = await workOf(tx, id);

  if (work?.status !== 'working') return;

  const change =
    'error' in outcome
      ? {
          status: 'blocked' as const,
          result: outcome.error.message,
          denied: Denied.safeParse(outcome.error.data).data ?? null,
        }
      : { status: 'done' as const, result: outcome.answer, visibleWith: [...outcome.permissions] };

  const [row] = await tx
    .update(assistantWorks)
    .set({ ...change, updatedAt: new Date() })
    .where(eq(assistantWorks.id, id))
    .returning();

  if (row) await announce(tx, row, row.status === 'done' ? 'done' : 'blocked');
};

export const workTurnJob = defineJob({
  queue: WORK_QUEUE,
  payload: TurnPayload,
  retry: { attempts: 1 },
  timeoutSeconds: 600,
  async handle({ orgId, payload }) {
    const work = await withOrg(orgId, (tx) => workOf(tx, payload.workId));

    if (work?.status !== 'working') return;

    const outcome = await turn(orgId, payload.memberId, work, payload.input);

    await withOrg(orgId, (tx) => settle(tx, work.id, outcome));
  },
  async onDead({ payload }, _error, tx) {
    await tx
      .update(assistantWorks)
      .set({
        status: 'blocked',
        result: "It couldn't finish this time. Assign it again to retry.",
        updatedAt: new Date(),
      })
      .where(and(eq(assistantWorks.id, payload.workId), eq(assistantWorks.status, 'working')));
  },
});
