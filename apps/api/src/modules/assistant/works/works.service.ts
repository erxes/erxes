import type { AssistantWork, GivenWorksQuery, GiveWorkInput } from '@erxes/core-contract';
import type { z } from 'zod';
import { assistantThreads, assistantWorks, caller, type Db, newId, users } from '@erxes/core-db';
import { ASSISTANT_WORK_OPEN } from '@erxes/core-db/assistantEnums';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { keysetPage } from '~/lib/keyset';
import { can } from '~/http/access';
import { fail, notAllowed, notFound } from '~/http/errors';
import { agentAmong, contactName, nameOfAgent, recordRef } from '~/modules/activities/noteMentions';
import { assertTimelineAccess } from '~/modules/activities/timelineAccess';
import { enqueueJob } from '~/modules/jobs/jobs';
import { markRecordRead } from '~/modules/notifications/inbox.service';
import { notify } from '~/modules/notifications/notifications.service';
import { permissionCatalog } from '~/modules/roles/roles.service';
import { WORK_QUEUE } from '../names';
import {
  type EscalationRow,
  escalationView,
  latestEscalation,
  latestEscalations,
  mayEscalate,
} from './escalationView';
import type { TurnPayload } from './turnPayload';

export type WorkRow = typeof assistantWorks.$inferSelect;

const ofRecord = (recordType: string, recordId: string) =>
  and(eq(assistantWorks.recordType, recordType), eq(assistantWorks.recordId, recordId));

/** What a work that moves on sets: news for who gave it, whatever they did with it before. */
export const moved = () => ({ updatedAt: new Date(), reviewedAt: null, snoozedUntil: null });

export const queueTurn = (client: Db, orgId: string, payload: TurnPayload) =>
  enqueueJob(client, { orgId, queue: WORK_QUEUE, payload });

/** An agent was given a record: its work and chat begin; undefined when one is open. */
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
    note?: string;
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

  if (open) return undefined;

  const threadId = newId();
  const id = newId();
  const { title, note, ...row } = work;
  const { link } = await recordRef(tx, work.recordType, work.recordId);

  await tx.insert(assistantThreads).values({
    id: threadId,
    userId: work.askedBy,
    actsAs: work.agentId,
    title: work.recordName ?? title,
    background: true,
  });

  const [started] = await tx
    .insert(assistantWorks)
    .values({ ...row, id, threadId, link })
    .returning();

  await queueTurn(tx, orgId, { workId: id, memberId: work.askedBy, note });

  return started;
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
    userIds: [work.askedBy],
    kind: 'core.assistant.work',
    title: `${agent} ${titles[status]}${where}`,
    body: await bodyOf(tx, work, status),
    link: record.link,
    entityType: work.recordType,
    entityId: work.recordId,
    dedupeKey: `work:${work.id}:${status}:${(work.snoozedUntil ?? work.updatedAt).getTime()}`,
    data: { record: name ?? null, context: name ? status : undefined, agent },
  });
};

/** The caller dealt with a work, so what told them of it is read. */
export const readNotices = (tx: Db, work: Pick<WorkRow, 'recordType' | 'recordId'>) =>
  markRecordRead(tx, {
    kind: 'core.assistant.work',
    entityType: work.recordType,
    entityId: work.recordId,
  });

export const nameOf = async (tx: Db, userId: string | null) => {
  const [row] = userId
    ? await tx.select({ name: users.fullName }).from(users).where(eq(users.id, userId))
    : [];

  return row?.name ?? 'A teammate';
};

/** The result was written with permissions this member lacks: they see the work, not what it says. */
export const isResultHidden = (
  me: Parameters<typeof can>[0],
  { visibleWith }: Pick<WorkRow, 'visibleWith'>,
) => visibleWith !== null && !visibleWith.every((action) => can(me, action));

const viewWith = (
  work: WorkRow,
  latest: EscalationRow | undefined,
): z.input<typeof AssistantWork> => {
  const me = caller('user');
  const permission = work.question?.permission;
  const hidden = isResultHidden(me, work);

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
    threadId: work.threadId,
    answeredBy: work.answeredBy,
    canEscalate: mayEscalate(work, latest),
    escalation: latest ? escalationView(latest) : null,
    updatedAt: work.updatedAt,
  };
};

export const viewOf = async (tx: Db, work: WorkRow) =>
  viewWith(work, await latestEscalation(tx, work.id));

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
 * The works the caller gave, latest change first. Each is one they were told of as it went
 * (`announce`), so the list asks no record again whether they still see it.
 */
export const listGivenWorks = async (tx: Db, { status, inbox, ...query }: GivenWorksQuery) => {
  const page = await keysetPage(
    tx,
    {
      table: assistantWorks,
      id: assistantWorks.id,
      createdAt: assistantWorks.updatedAt,
      scope: eq(assistantWorks.askedBy, caller('user').userId),
    },
    and(
      status && inArray(assistantWorks.status, status),
      inbox ? isNull(assistantWorks.reviewedAt) : undefined,
      inbox ? isNull(assistantWorks.snoozedUntil) : undefined,
    ),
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

  return {
    ...page,
    data: page.data.map((work) => ({
      ...viewWith(work, latest.get(work.id)),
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

/** Someone allowed to answers; the next turn runs with their rights. */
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

  if (question.permission && !can(me, question.permission)) throw notAllowed(question.permission);

  const [row] = await tx
    .update(assistantWorks)
    .set({ status: 'working', question: null, answeredBy: me.userId, ...moved() })
    .where(eq(assistantWorks.id, id))
    .returning();

  await queueTurn(tx, orgId, {
    workId: id,
    memberId: me.userId,
    input: `${await nameOf(tx, me.userId)} answered "${question.text}": ${option}`,
  });
  await readNotices(tx, work);

  if (!row) throw notFound('Work');

  return viewOf(tx, row);
};

const closeWork = async (tx: Db, record: { recordType: string; recordId: string }) => {
  const stopped = await tx
    .update(assistantWorks)
    .set({ status: 'stopped', question: null, ...moved() })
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

/** A member asks an AI employee for something on a record they see. */
export const giveWork = async (
  tx: Db,
  orgId: string,
  { recordType, recordId, agentId, note }: GiveWorkInput,
) => {
  await assertTimelineAccess(tx, recordType, recordId);

  if (!(await agentAmong(tx, [agentId]))) throw notFound('AI employee');

  const work = await startWork(tx, orgId, {
    recordType,
    recordId,
    recordName: await contactName(tx, recordType, recordId),
    askedBy: caller('user').userId,
    agentId,
    title: note,
    note,
  });

  if (!work) throw fail('NOT_ALLOWED', 'This record already has work going on');

  return viewOf(tx, work);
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
