import type { AssistantMessage, Models } from '@earendil-works/pi-ai';
import { GenerationTask, hook } from '@earendil-works/pi-durable';
import { agents, aiUsage, type Db, newId, runAs, system, users, withOrg } from '@erxes/core-db';
import { and, eq, gte, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { logger } from '~/logger';
import { notify } from '~/modules/notifications/notifications.service';
import { type AgentScope, type UsedBy, type UsedByNow, usedByNow } from './agent';
import { employeeLink } from './links';

const log = logger.child({ component: 'agents' });

const monthStart = sql`date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'`;

const tokens = sql`${aiUsage.inputTokens} + ${aiUsage.cacheReadTokens} + ${aiUsage.cacheWriteTokens} + ${aiUsage.outputTokens}`;

type Limited = Pick<
  typeof agents.$inferSelect,
  'id' | 'name' | 'monthlyTokenLimit' | 'createdBy' | 'userId'
>;

type Employee = Limited & { inTeam: boolean };

export const onTeam = sql<boolean>`coalesce(${users.status} = 'active', false)`;

export const usedThisMonth =
  sql<number>`coalesce((select sum(${tokens}) from ${aiUsage} where ${aiUsage.agentId} = ${agents.id} and ${aiUsage.createdAt} >= ${monthStart}), 0)`.mapWith(
    Number,
  );

const tokensOf = async (client: Db, agentId: string) => {
  const [row] = await client
    .select({ tokens: sql<number>`coalesce(sum(${tokens}), 0)`.mapWith(Number) })
    .from(aiUsage)
    .where(and(eq(aiUsage.agentId, agentId), gte(aiUsage.createdAt, monthStart)));

  return row?.tokens ?? 0;
};

const tellMaker = (client: Db, agent: Limited) =>
  runAs(system("an AI employee's limit notice"), () =>
    notify(client, {
      userIds: [agent.createdBy],
      kind: 'core.assistant.limit',
      title: `${agent.name} reached its monthly token limit`,
      body: 'Nothing new starts until next month or a higher limit.',
      link: employeeLink(agent.id),
      dedupeKey: `agent-limit:${agent.id}:${new Date().toISOString().slice(0, 7)}`,
      data: { agent: agent.name },
      ...(agent.userId ? { actorUserId: agent.userId } : {}),
    }),
  );

const overLimit = async (client: Db, agent: Limited) => {
  if (agent.monthlyTokenLimit === null) return false;

  if ((await tokensOf(client, agent.id)) < agent.monthlyTokenLimit) return false;

  await tellMaker(client, agent);

  return true;
};

export const refuseOverLimit = async (orgId: string, agent: Employee) => {
  if (!agent.inTeam) return;

  if (await withOrg(orgId, (tx) => overLimit(tx, agent)))
    throw fail('LIMIT_EXCEEDED', `${agent.name} reached its monthly token limit`);
};

const employeeOf = async (client: Db, agentId: string): Promise<Employee | undefined> => {
  const [agent] = await client
    .select({
      id: agents.id,
      name: agents.name,
      monthlyTokenLimit: agents.monthlyTokenLimit,
      createdBy: agents.createdBy,
      userId: agents.userId,
      inTeam: onTeam,
    })
    .from(agents)
    .leftJoin(users, eq(users.id, agents.userId))
    .where(eq(agents.id, agentId));

  return agent;
};

type Reply = Pick<AssistantMessage, 'provider' | 'model' | 'responseId' | 'usage'>;

export const recordUsage = async ({ orgId, key }: AgentScope, usedBy: UsedBy, reply: Reply) => {
  if (reply.usage.totalTokens <= 0) return;

  await withOrg(orgId, async (tx) => {
    await tx.insert(aiUsage).values({
      id: newId(),
      ...usedBy,
      conversation: key,
      provider: reply.provider,
      model: reply.model,
      responseId: reply.responseId ?? null,
      inputTokens: reply.usage.input,
      cacheReadTokens: reply.usage.cacheRead,
      cacheWriteTokens: reply.usage.cacheWrite,
      outputTokens: reply.usage.output,
    });

    const employee = usedBy.source === 'agent' ? await employeeOf(tx, usedBy.agentId) : undefined;

    if (employee?.inTeam) await overLimit(tx, employee);
  });
};

const record = async (scope: AgentScope, usedBy: UsedByNow, message: AssistantMessage) => {
  try {
    await recordUsage(scope, await usedByNow(usedBy), message);
  } catch (error) {
    log.error({ err: error, ...scope }, "agents: could not record a reply's tokens");
  }
};

export const usageHook = (scope: AgentScope, usedBy: UsedByNow) =>
  hook(GenerationTask, { afterResponse: (message) => record(scope, usedBy, message) });

/**
 * `models` with the tokens of a long conversation's summaries recorded too. The harness asks for
 * them with `completeSimple`, outside the replies `usageHook` sees.
 */
export const withSummaryUsage = (models: Models, scope: AgentScope, usedBy: UsedByNow): Models => {
  const completeSimple = models.completeSimple.bind(models);

  return Object.assign(models, {
    completeSimple: async (...request: Parameters<typeof completeSimple>) => {
      // Another member may write in a shared chat before the summary is done.
      const askedBy = await usedByNow(usedBy);
      const message = await completeSimple(...request);

      await record(scope, askedBy, message);

      return message;
    },
  });
};
