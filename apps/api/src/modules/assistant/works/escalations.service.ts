import { agentEscalations, assistantWorks, caller, type Db, newId, users } from '@erxes/core-db';
import { ASSISTANT_WORK_OPEN } from '@erxes/core-db/assistantEnums';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { can } from '~/http/access';
import { fail, notAllowed, notFound } from '~/http/errors';
import { nameOfAgent, recordRef } from '~/modules/activities/noteMentions';
import {
  assertTimelineAccess,
  isCoreTarget,
  pluginTimeline,
} from '~/modules/activities/timelineAccess';
import { recordAudit } from '~/modules/audit/audit.service';
import { enqueueJob } from '~/modules/jobs/jobs';
import { notify } from '~/modules/notifications/notifications.service';
import { allowedTo } from '~/modules/users/userRows';
import { ESCALATION_QUEUE } from '../names';
import { teamAgentOf } from '../teamAgent';
import { type EscalationRow, latestEscalation, mayEscalate } from './escalationView';
import { queueTurn, viewOf, type WorkRow } from './works.service';

const WEEK = 7 * 24 * 60 * 60 * 1000;

const workFor = async (tx: Db, id: string) => {
  const [work] = await tx
    .select()
    .from(assistantWorks)
    .where(eq(assistantWorks.id, id))
    .for('update');

  if (!work) throw notFound('Work');

  await assertTimelineAccess(tx, work.recordType, work.recordId);

  return work;
};

const touch = (tx: Db, id: string) =>
  tx
    .update(assistantWorks)
    .set({ updatedAt: new Date() })
    .where(eq(assistantWorks.id, id))
    .returning();

const nameOf = async (tx: Db, id: string | null) => {
  const [row] = id
    ? await tx.select({ name: users.fullName }).from(users).where(eq(users.id, id))
    : [];

  return row?.name ?? 'A teammate';
};

const timelineOf = async (tx: Db, recordType: string) => {
  if (isCoreTarget(recordType)) return { read: 'contacts.view', timeline: null };

  const timeline = await pluginTimeline(tx, recordType);

  return { read: timeline?.permission ?? null, timeline };
};

const holdersOf = async (tx: Db, work: WorkRow, permission: string, askerId: string) => {
  const { read } = await timelineOf(tx, work.recordType);
  const visible = and(...(work.visibleWith ?? []).map((action) => allowedTo(tx, action)));

  return tx
    .select({ id: users.id, seesQuestion: sql<boolean>`coalesce(${visible ?? sql`true`}, false)` })
    .from(users)
    .where(
      and(
        allowedTo(tx, permission),
        read ? allowedTo(tx, read) : undefined,
        eq(users.status, 'active'),
        eq(users.kind, 'member'),
        ne(users.id, askerId),
      ),
    );
};

export const recordReaders = async (tx: Db, id: string) => {
  const [work] = await tx.select().from(assistantWorks).where(eq(assistantWorks.id, id));

  if (!work?.denied) return null;

  const { timeline } = await timelineOf(tx, work.recordType);

  if (!timeline?.recordAccess) return null;

  const holders = await holdersOf(tx, work, work.denied.permission, caller('user').userId);

  return {
    timeline,
    type: work.recordType,
    id: work.recordId,
    userIds: holders.map((holder) => holder.id),
  };
};

const where = async (tx: Db, work: WorkRow) => {
  const record = await recordRef(tx, work.recordType, work.recordId);
  const name = work.recordName ?? record.label ?? null;

  return { record, name, on: name ? ` on ${name}` : '' };
};

/** The member who gave the work asks every active holder of what their role lacks. */
export const escalateWork = async (
  tx: Db,
  orgId: string,
  id: string,
  readers: ReadonlySet<string> | null,
) => {
  const work = await workFor(tx, id);
  const me = caller('user');

  if (!work.denied || !mayEscalate(work, await latestEscalation(tx, work.id)))
    throw fail('NOT_ALLOWED', 'Only who gave it asks, once, after it was refused for them');

  const { permission } = work.denied;

  const holders = (await holdersOf(tx, work, permission, me.userId)).filter(
    (holder) => !readers || readers.has(holder.id),
  );

  if (!holders.length) throw fail('NOT_ALLOWED', `Nobody here holds ${permission}`);

  const [escalation] = await tx
    .insert(agentEscalations)
    .values({
      id: newId(),
      workId: work.id,
      agentId: work.agentId,
      askerId: me.userId,
      permission,
      question: work.result ?? '',
      questionVisibleWith: work.visibleWith ?? [],
      expiresAt: new Date(Date.now() + WEEK),
    })
    .onConflictDoNothing()
    .returning();

  if (escalation) {
    const { record, name, on } = await where(tx, work);
    const asker = await nameOf(tx, me.userId);
    const agent = await nameOfAgent(tx, work.agentId);

    await enqueueJob(tx, {
      orgId,
      queue: ESCALATION_QUEUE,
      payload: { escalationId: escalation.id },
      runAt: escalation.expiresAt,
    });

    const notice = {
      kind: 'core.assistant.escalation',
      title: `${asker} needs your help${on}`,
      link: record.link,
      entityType: work.recordType,
      entityId: work.recordId,
      dedupeKey: `escalation:${escalation.id}`,
      data: { asker, agent, record: name, context: name ? 'asked_on' : 'asked' },
    };

    await notify(
      tx,
      [true, false].flatMap((seesQuestion) => {
        const userIds = holders
          .filter((holder) => holder.seesQuestion === seesQuestion)
          .map((h) => h.id);

        return userIds.length
          ? [
              {
                ...notice,
                userIds,
                body: seesQuestion ? escalation.question || undefined : undefined,
              },
            ]
          : [];
      }),
    );
    await recordAudit(tx, {
      action: 'agent_escalation.created',
      targetType: 'agent_escalation',
      targetId: escalation.id,
      targetLabel: name ?? undefined,
      metadata: { permission, workId: work.id, holders: holders.length },
    });
  }

  const [row] = await touch(tx, work.id);

  return viewOf(tx, row ?? work);
};

type Decision = { status: 'shared'; sharedText: string } | { status: 'declined'; note: string };

const goOn = async (tx: Db, orgId: string, work: WorkRow, said: string) => {
  const [open] = await tx
    .select({ id: assistantWorks.id })
    .from(assistantWorks)
    .where(
      and(
        eq(assistantWorks.recordType, work.recordType),
        eq(assistantWorks.recordId, work.recordId),
        inArray(assistantWorks.status, [...ASSISTANT_WORK_OPEN]),
      ),
    );

  if (open || work.status !== 'blocked') return;

  await tx
    .update(assistantWorks)
    .set({ status: 'working', result: null, denied: null, updatedAt: new Date() })
    .where(eq(assistantWorks.id, work.id));
  await queueTurn(tx, orgId, { workId: work.id, memberId: work.askedBy, input: said });
};

const tellAsker = async (tx: Db, work: WorkRow, row: EscalationRow, holder: string) => {
  const { record, name } = await where(tx, work);

  const titles = {
    shared: `${holder} answered your request`,
    declined: `${holder} declined your request`,
    expired: 'Nobody answered your request in 7 days',
    open: '',
  } as const;

  await notify(tx, {
    userIds: [row.askerId],
    kind: 'core.assistant.escalation',
    title: titles[row.status],
    body: row.sharedText ?? row.note ?? (row.question || undefined),
    link: record.link,
    entityType: work.recordType,
    entityId: work.recordId,
    dedupeKey: `escalation:${row.id}:${row.status}`,
    data: { holder, record: name, context: row.status },
  });
};

export const decideEscalation = async (tx: Db, orgId: string, id: string, decision: Decision) => {
  const me = caller('user');

  const [found] = await tx
    .select()
    .from(agentEscalations)
    .where(eq(agentEscalations.id, id))
    .for('update');

  if (!found) throw notFound('Request');

  const work = await workFor(tx, found.workId);

  if (!can(me, found.permission)) throw notAllowed(found.permission);

  if (found.askerId === me.userId) throw fail('NOT_ALLOWED', 'Someone else who holds it decides');

  if (found.status !== 'open' || found.expiresAt <= new Date())
    throw fail('NOT_ALLOWED', 'Someone already decided this, or it expired');

  if (decision.status === 'shared' && !(await teamAgentOf(tx, work.agentId)))
    throw fail('NOT_ALLOWED', 'This AI employee is no longer on the team');

  const [row] = await tx
    .update(agentEscalations)
    .set({ ...decision, decidedBy: me.userId, decidedAt: new Date(), updatedAt: new Date() })
    .where(eq(agentEscalations.id, id))
    .returning();

  if (!row) throw notFound('Request');

  await recordAudit(tx, {
    action: 'agent_escalation.decided',
    targetType: 'agent_escalation',
    targetId: row.id,
    metadata: { status: decision.status, permission: row.permission },
  });

  const holder = await nameOf(tx, me.userId);

  if (decision.status === 'shared')
    await goOn(
      tx,
      orgId,
      work,
      `${holder}, who holds ${row.permission}, answered the request "${row.question}" with:\n\n${decision.sharedText}\n\nGo on with exactly this. Add nothing they left out.`,
    );

  await tellAsker(tx, work, row, holder);

  const [after] = await touch(tx, work.id);

  return viewOf(tx, after ?? work);
};

/** A week without an answer: the request expires and the asker hears. */
export const expireEscalation = async (tx: Db, id: string) => {
  const [row] = await tx
    .update(agentEscalations)
    .set({ status: 'expired', updatedAt: new Date() })
    .where(and(eq(agentEscalations.id, id), eq(agentEscalations.status, 'open')))
    .returning();

  if (!row) return;

  const [work] = await touch(tx, row.workId);

  if (work) await tellAsker(tx, work, row, '');
};
