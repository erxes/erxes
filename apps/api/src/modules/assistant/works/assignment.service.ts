import type { GiveWorkInput } from '@erxes/core-contract';
import { assistantThreads, assistantWorks, caller, type Db, newId } from '@erxes/core-db';
import { fail, notFound } from '~/http/errors';
import { agentAmong, contactName, recordRef } from '~/modules/activities/noteMentions';
import { assertTimelineAccess } from '~/modules/activities/timelineAccess';
import { closeWork, openWork, queueTurn, viewOf } from './works.service';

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
  if (await openWork(tx, work)) return undefined;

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

  const open = await openWork(tx, record);

  if (open && !assigned.userIds.includes(open.agentId)) await closeWork(tx, record);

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
