import type { AssistantWork, CursorQuery } from '@erxes/core-contract';
import type { z } from 'zod';
import { assistantThreads, assistantWorks, caller, type Db, newId, users } from '@erxes/core-db';
import { ASSISTANT_WORK_OPEN } from '@erxes/core-db/assistantEnums';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { keysetPage } from '~/lib/keyset';
import { can } from '~/http/access';
import { fail, notAllowed, notFound } from '~/http/errors';
import { agentAmong, nameOfAgent, recordRef } from '~/modules/activities/noteMentions';
import { assertTimelineAccess } from '~/modules/activities/timelineAccess';
import { enqueueJob } from '~/modules/jobs/jobs';
import { notify } from '~/modules/notifications/notifications.service';
import { permissionCatalog } from '~/modules/roles/roles.service';
import { activeOrAllowed } from '~/modules/users/userRows';
import { WORK_QUEUE } from '../names';
import {
  type EscalationRow,
  escalationView,
  latestEscalation,
  latestEscalations,
  mayEscalate,
} from './escalationView';
import type { TurnPayload } from './turnPayload';
import { inactiveMembers, leftAskers } from './workRunner';

export type WorkRow = typeof assistantWorks.$inferSelect;

const ofRecord = (recordType: string, recordId: string) =>
  and(eq(assistantWorks.recordType, recordType), eq(assistantWorks.recordId, recordId));

export const queueTurn = (client: Db, orgId: string, payload: TurnPayload) =>
  enqueueJob(client, { orgId, queue: WORK_QUEUE, payload });

/** An agent was assigned a record: its work and chat begin, unless one is open. */
const startWork = async (
  tx: Db,
  orgId: string,
  work: {
    recordType: string;
    recordId: string;
    recordName?: string;
    askedBy: string;
    agentId: string;
    title: string;
  },
) => {
  const [open] = await tx
    .select({ id: assistantWorks.id })
    .from(assistantWorks)
    .where(
      and(
        ofRecord(work.recordType, work.recordId),
        inArray(assistantWorks.status, [...ASSISTANT_WORK_OPEN]),
      ),
    );

  if (open) return;

  const threadId = newId();
  const id = newId();
  const { title, ...row } = work;
  const { link } = await recordRef(tx, work.recordType, work.recordId);

  await tx.insert(assistantThreads).values({
    id: threadId,
    userId: work.askedBy,
    actsAs: work.agentId,
    title: work.recordName ?? title,
    background: true,
    purpose: 'work',
  });
  await tx.insert(assistantWorks).values({ ...row, id, threadId, link });
  await queueTurn(tx, orgId, { workId: id });
};

const titles = {
  needs_you: 'needs you',
  done: 'finished',
  partial: 'finished part of it',
  blocked: 'is blocked',
} as const;

const refusalOf = async (tx: Db, denied: NonNullable<WorkRow['denied']>) => {
  const label =
    (await permissionCatalog(tx)).find((entry) => entry.action === denied.permission)?.label ??
    denied.permission;

  return denied.lacking === 'agent' ? `Its access lacks: ${label}` : `Needs: ${label}`;
};

const bodyOf = async (tx: Db, work: WorkRow, status: keyof typeof titles) => {
  if (status === 'needs_you') return work.question?.text;

  return work.result ?? (work.denied ? refusalOf(tx, work.denied) : undefined);
};

/** Whoever assigned it hears when it needs someone, finishes or is blocked. */
export const announce = async (tx: Db, work: WorkRow, status: keyof typeof titles) => {
  const record = await recordRef(tx, work.recordType, work.recordId);
  const name = work.recordName ?? record.label;
  const where = name ? ` on ${name}` : '';
  const agent = await nameOfAgent(tx, work.agentId);

  await notify(tx, {
    userIds: await activeOrAllowed(tx, work.askedBy, 'assistant.manage'),
    kind: 'core.assistant.work',
    title: `${agent} ${titles[status]}${where}`,
    body: await bodyOf(tx, work, status),
    link: record.link,
    entityType: work.recordType,
    entityId: work.recordId,
    dedupeKey: `work:${work.id}:${status}:${work.updatedAt.getTime()}`,
    data: { record: name ?? null, context: name ? status : undefined, agent },
  });
};

const viewWith = (
  work: WorkRow,
  latest: EscalationRow | undefined,
  askerLeft: boolean,
): z.input<typeof AssistantWork> => {
  const me = caller('user');
  const permission = work.question?.permission;
  const hidden = work.visibleWith ? !work.visibleWith.every((action) => can(me, action)) : false;

  return {
    id: work.id,
    recordType: work.recordType,
    recordId: work.recordId,
    status: work.status,
    steps: work.steps,
    question: work.question,
    canAnswer: work.status === 'needs_you' && (!permission || can(me, permission)),
    result: hidden ? null : work.result,
    hidden,
    denied: work.denied,
    agentId: work.agentId,
    askedBy: work.askedBy,
    answeredBy: work.answeredBy,
    canEscalate: mayEscalate(work, latest, askerLeft),
    escalation: latest ? escalationView(latest) : null,
    updatedAt: work.updatedAt,
  };
};

export const viewOf = async (tx: Db, work: WorkRow) =>
  viewWith(
    work,
    await latestEscalation(tx, work.id),
    (await leftAskers(tx, [work.askedBy])).size > 0,
  );

const givenOrStranded = (tx: Db) => {
  const me = caller('user');
  const given = eq(assistantWorks.askedBy, me.userId);

  if (!can(me, 'assistant.manage')) return given;

  return or(
    given,
    and(
      inArray(assistantWorks.askedBy, inactiveMembers(tx)),
      inArray(assistantWorks.status, [...ASSISTANT_WORK_OPEN, 'blocked']),
    ),
  );
};

export const getWork = async (tx: Db, record: { recordType: string; recordId: string }) => {
  await assertTimelineAccess(tx, record.recordType, record.recordId);

  const [work] = await tx
    .select()
    .from(assistantWorks)
    .where(ofRecord(record.recordType, record.recordId))
    .orderBy(desc(assistantWorks.createdAt))
    .limit(1);

  return work ? viewOf(tx, work) : null;
};

/**
 * The works the caller gave, and for a manager the unfinished ones whose giver left, latest change
 * first. Each is one they were told of as it went (`announce`), so the list asks no record again
 * whether they still see it.
 */
export const listGivenWorks = async (tx: Db, query: CursorQuery) => {
  const page = await keysetPage(
    tx,
    {
      table: assistantWorks,
      id: assistantWorks.id,
      createdAt: assistantWorks.updatedAt,
      scope: givenOrStranded(tx),
    },
    undefined,
    query,
    (where, orderBy, limit) =>
      tx
        .select()
        .from(assistantWorks)
        .where(where)
        .orderBy(...orderBy)
        .limit(limit),
  );

  const agentIds = [...new Set(page.data.map((work) => work.agentId))];

  const agents = agentIds.length
    ? await tx
        .select({ id: users.id, name: users.fullName })
        .from(users)
        .where(inArray(users.id, agentIds))
    : [];

  const names = new Map(agents.map((agent) => [agent.id, agent.name]));

  const latest = await latestEscalations(
    tx,
    page.data.map((work) => work.id),
  );

  const left = await leftAskers(tx, [...new Set(page.data.map((work) => work.askedBy))]);

  return {
    ...page,
    data: page.data.map((work) => ({
      ...viewWith(work, latest.get(work.id), left.has(work.askedBy)),
      recordName: work.recordName,
      link: work.link,
      agentName: names.get(work.agentId) ?? 'The AI employee',
    })),
  };
};

export const workTarget = async (tx: Db, id: string) => {
  const [work] = await tx
    .select({ targetType: assistantWorks.recordType, targetId: assistantWorks.recordId })
    .from(assistantWorks)
    .where(eq(assistantWorks.id, id));

  if (!work) throw notFound('Work');

  return work;
};

/** Someone allowed to picks an option; the next turn runs with their rights. */
export const answerWork = async (tx: Db, orgId: string, id: string, option: string) => {
  const me = caller('user');

  const [work] = await tx
    .select()
    .from(assistantWorks)
    .where(eq(assistantWorks.id, id))
    .for('update');

  if (!work) throw notFound('Work');

  await assertTimelineAccess(tx, work.recordType, work.recordId);

  const { question } = work;

  if (work.status !== 'needs_you' || !question)
    throw fail(
      'NOT_ALLOWED',
      `${await nameOfAgent(tx, work.agentId)} is not waiting for an answer`,
    );

  if (!question.options.includes(option)) {
    const message = `Pick one of: ${question.options.join(', ')}`;

    throw fail('INVALID_INPUT', message, { issues: [{ path: ['option'], message }] });
  }

  if (question.permission && !can(me, question.permission)) throw notAllowed(question.permission);

  const [who] = await tx
    .select({ name: users.fullName })
    .from(users)
    .where(eq(users.id, me.userId));

  const [row] = await tx
    .update(assistantWorks)
    .set({ status: 'working', question: null, answeredBy: me.userId, updatedAt: new Date() })
    .where(eq(assistantWorks.id, id))
    .returning();

  await queueTurn(tx, orgId, {
    workId: id,
    input: `${who?.name ?? 'A teammate'} answered "${question.text}": ${option}`,
  });

  if (!row) throw notFound('Work');

  return viewOf(tx, row);
};

const closeWork = async (tx: Db, record: { recordType: string; recordId: string }) => {
  const stopped = await tx
    .update(assistantWorks)
    .set({ status: 'stopped', question: null, updatedAt: new Date() })
    .where(
      and(
        ofRecord(record.recordType, record.recordId),
        inArray(assistantWorks.status, [...ASSISTANT_WORK_OPEN]),
      ),
    )
    .returning({ id: assistantWorks.id });

  return { stopped: stopped.length > 0 };
};

export const stopWork = async (tx: Db, record: { recordType: string; recordId: string }) => {
  await assertTimelineAccess(tx, record.recordType, record.recordId);

  return closeWork(tx, record);
};

export const followAssignment = async (
  tx: Db,
  orgId: string,
  record: { recordType: string; recordId: string },
  assigned: { userIds: string[]; by?: string; title: string; recordName?: string },
) => {
  const agentId = await agentAmong(tx, assigned.userIds);

  if (!agentId) {
    await closeWork(tx, record);

    return undefined;
  }

  if (assigned.by)
    await startWork(tx, orgId, {
      ...record,
      recordName: assigned.recordName,
      askedBy: assigned.by,
      agentId,
      title: assigned.title,
    });

  return agentId;
};
