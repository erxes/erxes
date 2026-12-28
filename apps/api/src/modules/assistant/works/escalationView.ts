import type { AgentEscalation } from '@erxes/core-contract';
import { agentEscalations, type assistantWorks, caller, type Db } from '@erxes/core-db';
import { desc, eq, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import { can } from '~/http/access';

export type EscalationRow = typeof agentEscalations.$inferSelect;

type WorkRow = typeof assistantWorks.$inferSelect;

const STANDING = new Set<EscalationRow['status']>(['open', 'declined', 'expired']);

export const latestEscalation = async (client: Db, workId: string) => {
  const [row] = await client
    .select()
    .from(agentEscalations)
    .where(eq(agentEscalations.workId, workId))
    .orderBy(desc(agentEscalations.createdAt))
    .limit(1);

  return row;
};

/** The latest escalation of each work that has one, by work. */
export const latestEscalations = async (client: Db, workIds: string[]) => {
  const rows = workIds.length
    ? await client
        .selectDistinctOn([agentEscalations.workId])
        .from(agentEscalations)
        .where(inArray(agentEscalations.workId, workIds))
        .orderBy(agentEscalations.workId, desc(agentEscalations.createdAt))
    : [];

  return new Map(rows.map((row) => [row.workId, row]));
};

/** The member who gave it may ask, once per refusal, who holds what their role lacks. */
export const mayEscalate = (work: WorkRow, latest: EscalationRow | undefined) =>
  work.status === 'blocked' &&
  work.denied?.lacking === 'member' &&
  work.askedBy === caller('user').userId &&
  !(latest?.permission === work.denied.permission && STANDING.has(latest.status));

export const escalationView = (
  row: EscalationRow,
  work: Pick<WorkRow, 'result' | 'visibleWith'>,
): z.input<typeof AgentEscalation> => {
  const me = caller('user');
  const holds = can(me, row.permission);
  const asker = row.askerId === me.userId;
  const reads = holds || asker;

  const questionPermissions =
    row.questionVisibleWith ??
    (row.question === (work.result ?? '') ? (work.visibleWith ?? []) : null);

  const readsQuestion = asker || (questionPermissions?.every((action) => can(me, action)) ?? false);

  return {
    id: row.id,
    permission: row.permission,
    question: readsQuestion ? row.question : null,
    status: row.status,
    askerId: row.askerId,
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt,
    sharedText: reads ? row.sharedText : null,
    note: reads ? row.note : null,
    expiresAt: row.expiresAt,
    canDecide:
      row.status === 'open' && row.expiresAt > new Date() && holds && row.askerId !== me.userId,
  };
};
