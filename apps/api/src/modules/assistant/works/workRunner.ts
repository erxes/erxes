import { agentEscalations, type Db, users } from '@erxes/core-db';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';

interface WorkPeople {
  id: string;
  askedBy: string;
  answeredBy: string | null;
}

const canRun = sql`(${users.status} = 'active' AND ${users.canSignIn} AND ${users.kind} = 'member')`;

const lastHolder = async (tx: Db, workId: string) => {
  const [row] = await tx
    .select({ decidedBy: agentEscalations.decidedBy })
    .from(agentEscalations)
    .where(and(eq(agentEscalations.workId, workId), eq(agentEscalations.status, 'shared')))
    .orderBy(desc(agentEscalations.decidedAt))
    .limit(1);

  return row?.decidedBy ?? null;
};

export const workRunner = async (tx: Db, work: WorkPeople) => {
  const candidates = [work.answeredBy, work.askedBy, await lastHolder(tx, work.id)].filter(
    (id): id is string => id !== null,
  );

  const active = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, candidates), canRun));

  const ids = new Set(active.map((row) => row.id));

  return candidates.find((id) => ids.has(id)) ?? null;
};

export const inactiveMembers = (tx: Db) =>
  tx
    .select({ id: users.id })
    .from(users)
    .where(sql`NOT ${canRun}`);

export const leftAskers = async (tx: Db, askedBy: string[]) => {
  const left = askedBy.length
    ? await tx
        .select({ id: users.id })
        .from(users)
        .where(and(inArray(users.id, askedBy), sql`NOT ${canRun}`))
    : [];

  return new Set(left.map((row) => row.id));
};
