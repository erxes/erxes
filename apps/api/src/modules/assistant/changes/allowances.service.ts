import { assistantAllowances, caller, type Db, newId } from '@erxes/core-db';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { notFound } from '~/http/errors';
import type { Thread } from '../threadCaller';

/** The member's assistant, or an AI employee working for them. */
const given = (userId: string, agentId: string | null) =>
  and(
    eq(assistantAllowances.userId, userId),
    agentId ? eq(assistantAllowances.agentId, agentId) : isNull(assistantAllowances.agentId),
  );

export const isAllowed = async (
  tx: Db,
  { speaker, actsAs }: Pick<Thread, 'speaker' | 'actsAs'>,
  action: string,
) => {
  const [row] = await tx
    .select({ id: assistantAllowances.id })
    .from(assistantAllowances)
    .where(and(given(speaker, actsAs), eq(assistantAllowances.action, action)))
    .limit(1);

  return row !== undefined;
};

export const allow = (
  tx: Db,
  allowance: Pick<
    typeof assistantAllowances.$inferInsert,
    'userId' | 'agentId' | 'action' | 'label'
  >,
) =>
  tx
    .insert(assistantAllowances)
    .values({ id: newId(), ...allowance })
    .onConflictDoNothing();

export const listAllowances = async (tx: Db, agentId: string | null) => ({
  data: await tx
    .select()
    .from(assistantAllowances)
    .where(given(caller('user').userId, agentId))
    .orderBy(desc(assistantAllowances.createdAt), desc(assistantAllowances.id)),
});

export const removeAllowance = async (tx: Db, id: string) => {
  const [row] = await tx
    .delete(assistantAllowances)
    .where(
      and(eq(assistantAllowances.id, id), eq(assistantAllowances.userId, caller('user').userId)),
    )
    .returning({ id: assistantAllowances.id });

  if (!row) throw notFound('Permission');

  return { ok: true as const };
};
