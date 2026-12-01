import { activities, companies, type ContentType, customers, type Db } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { contactLabel } from '~/modules/activities/contactRecords';
import { recordAudit } from '~/modules/audit/audit.service';

/**
 * A record moved from another system keeps when it was first made: its `createdAt` and its
 * timeline's `<type>.created` entry move to that time. The audit log says so; the timeline
 * gets no "updated" entry, since nothing about the record itself changed.
 */
export const keepCreatedAt = async (tx: Db, type: ContentType, id: string, createdAt: Date) => {
  const table = type === 'company' ? companies : customers;

  const [before] = await tx.select().from(table).where(eq(table.id, id)).limit(1);

  if (!before || before.createdAt.getTime() === createdAt.getTime()) return;

  await tx.update(table).set({ createdAt }).where(eq(table.id, id));
  await tx
    .update(activities)
    .set({ occurredAt: createdAt })
    .where(
      and(
        eq(activities.targetType, type),
        eq(activities.targetId, id),
        eq(activities.type, `${type}.created`),
      ),
    );
  await recordAudit(tx, {
    action: `${type}.updated`,
    targetType: type,
    targetId: id,
    targetLabel: contactLabel(type, before),
    changes: { createdAt: [before.createdAt.toISOString(), createdAt.toISOString()] },
  });
};
