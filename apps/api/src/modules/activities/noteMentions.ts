import { type ActivityTarget } from '@erxes/core-contract';
import { caller, companies, customers, type Db, requestOrgId, users } from '@erxes/core-db';
import { and, eq, inArray } from 'drizzle-orm';
import { MENTION_QUEUE } from '~/modules/assistant/names';
import { enqueueJob } from '~/modules/jobs/jobs';
import { notify } from '~/modules/notifications/notifications.service';
import { customerName } from './names';
import { isCoreTarget, pluginTimeline } from './timelineAccess';

const contactLabel = async (client: Db, targetType: ActivityTarget, targetId: string) => {
  const [row] =
    targetType === 'customer'
      ? await client
          .select({ name: customerName })
          .from(customers)
          .where(eq(customers.id, targetId))
      : await client
          .select({ name: companies.primaryName })
          .from(companies)
          .where(eq(companies.id, targetId));

  return row?.name ?? undefined;
};

/** A customer's or company's name; undefined for a plugin's record, which core can't name. */
export const contactName = async (client: Db, targetType: string, targetId: string) =>
  isCoreTarget(targetType) ? contactLabel(client, targetType, targetId) : undefined;

/** Who owns a customer or company now, kept so until the transaction ends. */
export const contactOwner = async (client: Db, targetType: ActivityTarget, targetId: string) => {
  const table = targetType === 'customer' ? customers : companies;

  const [row] = await client
    .select({ ownerId: table.ownerId })
    .from(table)
    .where(eq(table.id, targetId))
    .for('share');

  return row?.ownerId ?? null;
};

export const recordRef = async (client: Db, targetType: string, targetId: string) => {
  const id = encodeURIComponent(targetId);

  if (isCoreTarget(targetType))
    return {
      link: `/contacts/${targetType === 'customer' ? 'customers' : 'companies'}/${id}`,
      label: await contactLabel(client, targetType, targetId),
    };

  const timeline = await pluginTimeline(client, targetType);

  return { link: timeline?.link?.replace('{id}', id), label: timeline?.label };
};

const snippet = (body: string) => (body.length > 140 ? `${body.slice(0, 140)}…` : body);

export const agentAmong = async (client: Db, ids: string[]) => {
  if (!ids.length) return undefined;

  const [row] = await client
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, ids), eq(users.kind, 'agent'), eq(users.status, 'active')))
    .limit(1);

  return row?.id;
};

export const nameOfAgent = async (client: Db, id: string) => {
  const [row] = await client
    .select({ name: users.fullName })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);

  return row?.name ?? 'The AI employee';
};

const contextOf = (answered: boolean, label?: string) => {
  if (answered) return label ? 'answered' : 'assistant';

  return label ? 'on' : undefined;
};

/** Mentioned members hear about it (people already mentioned before an edit don't, again). */
export const notifyMentions = async (
  tx: Db,
  note: { id: string; targetType: string; targetId: string; body: string },
  userIds: string[],
) => {
  const agent = await agentAmong(tx, userIds);
  const recipients = userIds.filter((id) => id !== caller('user').userId && id !== agent);

  if (agent) {
    await enqueueJob(tx, {
      orgId: requestOrgId(),
      queue: MENTION_QUEUE,
      payload: { noteId: note.id, askerId: caller('user').userId, agentId: agent },
      dedupeKey: `${MENTION_QUEUE}:${note.id}`,
    });
  }

  if (!recipients.length) return;

  const record = await recordRef(tx, note.targetType, note.targetId);
  const where = record.label ? ` on ${record.label}` : '';
  const answered = caller('user').assistant === 'org';
  const context = contextOf(answered, record.label);
  const agentName = answered ? await nameOfAgent(tx, caller('user').userId) : null;

  await notify(tx, {
    userIds: recipients,
    kind: 'core.note.mentioned',
    title: agentName ? `${agentName} answered you${where}` : `You were mentioned in a note${where}`,
    body: snippet(note.body),
    link: record.link,
    entityType: note.targetType,
    entityId: note.targetId,
    dedupeKey: `note:${note.id}:${recipients.join(',')}`,
    note: { id: note.id, body: note.body },
    data: {
      record: record.label ?? null,
      context,
      ...(agentName ? { agent: agentName } : {}),
    },
  });
};
