import { agents, agentUsage, type Db } from '@erxes/core-db';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { notify } from '~/modules/notifications/notifications.service';
import type { RunUsage } from './runs';

const thisMonth = sql<string>`(date_trunc('month', now() at time zone 'UTC'))::date`;

type Limited = Pick<typeof agents.$inferSelect, 'id' | 'name' | 'monthlyTokenLimit' | 'createdBy'>;

export const usedThisMonth =
  sql<number>`coalesce((select ${agentUsage.tokens} from ${agentUsage} where ${agentUsage.agentId} = ${agents.id} and ${agentUsage.month} = ${thisMonth}), 0)`.mapWith(
    Number,
  );

const tokensOf = async (client: Db, agentId: string) => {
  const [row] = await client
    .select({ tokens: agentUsage.tokens })
    .from(agentUsage)
    .where(and(eq(agentUsage.agentId, agentId), eq(agentUsage.month, thisMonth)));

  return row?.tokens ?? 0;
};

/** Its tokens this month reached its limit; the first time this month, its maker hears. */
export const overLimit = async (client: Db, agent: Limited) => {
  if (agent.monthlyTokenLimit === null) return false;

  if ((await tokensOf(client, agent.id)) < agent.monthlyTokenLimit) return false;

  const [first] = await client
    .update(agentUsage)
    .set({ toldAt: new Date() })
    .where(
      and(
        eq(agentUsage.agentId, agent.id),
        eq(agentUsage.month, thisMonth),
        isNull(agentUsage.toldAt),
      ),
    )
    .returning({ month: agentUsage.month });

  if (first)
    await notify(client, {
      userIds: [agent.createdBy],
      kind: 'core.assistant.limit',
      title: `${agent.name} reached its monthly token limit`,
      body: 'Nothing new starts until next month or a higher limit.',
      link: `/settings/agents/${encodeURIComponent(agent.id)}`,
      dedupeKey: `agent-limit:${agent.id}:${first.month}`,
      data: { agent: agent.name },
    });

  return true;
};

export const countUsage = async (client: Db, agentId: string, usage: RunUsage) => {
  if (!usage) return;

  const tokens = usage.inputTokens + usage.outputTokens;

  await client
    .insert(agentUsage)
    .values({ agentId, month: thisMonth, tokens })
    .onConflictDoUpdate({
      target: [agentUsage.orgId, agentUsage.agentId, agentUsage.month],
      set: { tokens: sql`${agentUsage.tokens} + ${tokens}`, updatedAt: new Date() },
    });
};
