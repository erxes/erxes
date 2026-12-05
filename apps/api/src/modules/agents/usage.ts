import { agents, agentUsage, type Db, withOrg } from '@erxes/core-db';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { notify } from '~/modules/notifications/notifications.service';
import type { RunUsage } from './runs';

const thisMonth = sql<string>`(date_trunc('month', now() at time zone 'UTC'))::date`;

type Limited = Pick<
  typeof agents.$inferSelect,
  'id' | 'name' | 'monthlyTokenLimit' | 'createdBy' | 'userId'
>;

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

const notifyIfReached = async (client: Db, agent: Limited) => {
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
      ...(agent.userId ? { actorUserId: agent.userId } : {}),
    });
};

/** Its tokens this month reached its limit; the first time this month, its maker hears. */
export const overLimit = async (client: Db, agent: Limited) => {
  if (agent.monthlyTokenLimit === null) return false;

  if ((await tokensOf(client, agent.id)) < agent.monthlyTokenLimit) return false;

  await notifyIfReached(client, agent);

  return true;
};

export const countUsage = async (client: Db, agentId: string, usage: RunUsage) => {
  if (!usage) return;

  const tokens = usage.inputTokens + usage.outputTokens;

  const [total] = await client
    .insert(agentUsage)
    .values({ agentId, month: thisMonth, tokens })
    .onConflictDoUpdate({
      target: [agentUsage.orgId, agentUsage.agentId, agentUsage.month],
      set: { tokens: sql`${agentUsage.tokens} + ${tokens}`, updatedAt: new Date() },
    })
    .returning({ tokens: agentUsage.tokens });

  const [agent] = await client
    .select({
      id: agents.id,
      name: agents.name,
      monthlyTokenLimit: agents.monthlyTokenLimit,
      createdBy: agents.createdBy,
      userId: agents.userId,
    })
    .from(agents)
    .where(eq(agents.id, agentId));

  const limit = agent?.monthlyTokenLimit ?? null;

  if (agent && limit !== null && (total?.tokens ?? 0) >= limit)
    await notifyIfReached(client, agent);
};

type Employee = Limited & { inTeam: boolean };

export const refuseOverLimit = async (client: Db, agent: Employee) => {
  if (agent.inTeam && (await overLimit(client, agent)))
    throw fail('LIMIT_EXCEEDED', `${agent.name} reached its monthly token limit`);
};

export const chargeTo =
  (orgId: string, agent: Pick<Employee, 'id' | 'inTeam'>) => async (usage: RunUsage) => {
    if (agent.inTeam) await withOrg(orgId, (tx) => countUsage(tx, agent.id, usage));
  };
