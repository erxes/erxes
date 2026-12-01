import { activities, companies, type ContentType, customers, type Db } from '@erxes/core-db';
import { and, eq, max, sql } from 'drizzle-orm';
import { contactLabel } from '~/modules/activities/contactRecords';
import { recordAudit } from '~/modules/audit/audit.service';

/**
 * A record moved from another system keeps when it was first made: its `createdAt` and its
 * timeline's `<type>.created` entry move to that time, and its last activity follows the
 * newest entry. A record the import just made takes it quietly; an existing one counts as
 * updated in the audit log, with no "updated" entry on the timeline.
 */
export const keepCreatedAt = async (
  tx: Db,
  type: ContentType,
  id: string,
  createdAt: Date,
  isNew: boolean,
) => {
  const table = type === 'company' ? companies : customers;
  const at = createdAt.toISOString();

  // Locked, so imports racing on one record each audit the time they replaced.
  const [before] = await tx.select().from(table).where(eq(table.id, id)).for('update');

  const [moved] = await tx
    .update(table)
    .set(isNew ? { createdAt } : { createdAt, updatedAt: sql`now()` })
    .where(and(eq(table.id, id), sql`${table.createdAt} is distinct from ${at}::timestamptz`))
    .returning({ id: table.id });

  if (!before || !moved) return;

  const ofRecord = and(eq(activities.targetType, type), eq(activities.targetId, id));

  await tx
    .update(activities)
    .set({ occurredAt: createdAt })
    .where(and(ofRecord, eq(activities.type, `${type}.created`)));

  const newest = tx
    .select({ at: max(activities.occurredAt) })
    .from(activities)
    .where(ofRecord);

  await tx
    .update(table)
    .set({ lastActivityAt: sql`greatest(${at}::timestamptz, (${newest}))` })
    .where(eq(table.id, id));

  if (isNew) return;

  await recordAudit(tx, {
    action: `${type}.updated`,
    targetType: type,
    targetId: id,
    targetLabel: contactLabel(type, before),
    changes: { createdAt: [before.createdAt.toISOString(), at] },
  });
};
