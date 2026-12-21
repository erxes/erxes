import { agentEscalations, type Db, roles, users } from '@erxes/core-db';
import { and, desc, eq, exists, inArray, not, sql } from 'drizzle-orm';
import { actsNow } from '~/modules/supportAccess/onVisit';

interface WorkPeople {
  id: string;
  askedBy: string;
  answeredBy: string | null;
}

const withRole = (tx: Db) =>
  exists(
    tx
      .select({ key: roles.key })
      .from(roles)
      .where(and(eq(roles.orgId, users.orgId), eq(roles.key, users.role))),
  );

const canRun = (tx: Db) =>
  sql`(${users.status} = 'active' AND ${users.canSignIn} AND ${users.kind} = 'member' AND ${withRole(tx)} AND ${actsNow(tx)})`;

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
    .where(and(inArray(users.id, candidates), canRun(tx)));

  const ids = new Set(active.map((row) => row.id));

  return candidates.find((id) => ids.has(id)) ?? null;
};

export const inactiveMembers = (tx: Db) =>
  tx
    .select({ id: users.id })
    .from(users)
    .where(not(canRun(tx)));

export const leftAskers = async (tx: Db, askedBy: string[]) => {
  const left = askedBy.length
    ? await tx
        .select({ id: users.id })
        .from(users)
        .where(and(inArray(users.id, askedBy), not(canRun(tx))))
    : [];

  return new Set(left.map((row) => row.id));
};
