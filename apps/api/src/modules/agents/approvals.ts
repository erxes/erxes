import {
  AGENT_APPROVALS_MAX,
  type PluginAgentConversation,
  PluginAgentApprovalRequested,
} from '@erxes/core-contract';
import { agentApprovals, type Db, newId, withOrg } from '@erxes/core-db';
import { and, count, desc, eq, gt, inArray, lt, lte, or, sql, sum } from 'drizzle-orm';
import { z } from 'zod';
import { oneRow } from '~/lib/rows';
import type { CallAnswer } from '~/modules/apiTools/results';
import { publishCoreEvents } from '~/modules/events/events.service';

/** How long a person has to answer. */
const EXPIRES_HOURS = 24;

/** The requests one conversation may have waiting, so a customer can't flood the team. */
const WAITING_MAX = 5;

/** Longer than a call may take: one still running then was cut off, and nobody knows how it ended. */
const CUT_OFF_MINUTES = 5;

type Row = typeof agentApprovals.$inferSelect;

export type NewCall = PluginAgentConversation &
  Pick<
    Row,
    | 'orgId'
    | 'plugin'
    | 'portalId'
    | 'customerId'
    | 'procedure'
    | 'summary'
    | 'input'
    | 'amount'
    | 'currency'
  >;

const inConversation = ({
  plugin,
  key,
  instance,
  conversation,
}: PluginAgentConversation & { plugin: string }) =>
  and(
    eq(agentApprovals.plugin, plugin),
    eq(agentApprovals.agentKey, key),
    eq(agentApprovals.instance, instance),
    eq(agentApprovals.conversation, conversation),
  );

const lock = (tx: Db, { orgId, plugin, key, instance }: NewCall, what: string) =>
  tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${[orgId, plugin, key, instance, what].join(':')}, 0))`,
  );

/** Calls of one agent's procedure count one after another, so two at once can't both fit a limit. */
export const lockAction = (tx: Db, call: NewCall) => lock(tx, call, call.procedure);

/**
 * What the agent did itself with the procedure in the last 24 hours, for the customer or in the
 * conversation, in the call's currency. A call nobody knows the end of counts.
 */
export const spentToday = async (tx: Db, call: NewCall) => {
  const [spent] = await tx
    .select({ total: sum(agentApprovals.amount).mapWith(Number) })
    .from(agentApprovals)
    .where(
      and(
        eq(agentApprovals.plugin, call.plugin),
        eq(agentApprovals.agentKey, call.key),
        eq(agentApprovals.instance, call.instance),
        eq(agentApprovals.procedure, call.procedure),
        eq(agentApprovals.currency, call.currency ?? ''),
        eq(agentApprovals.asked, false),
        inArray(agentApprovals.status, ['running', 'done', 'unknown']),
        gt(agentApprovals.createdAt, sql`now() - interval '24 hours'`),
        or(
          eq(agentApprovals.conversation, call.conversation),
          call.customerId ? eq(agentApprovals.customerId, call.customerId) : undefined,
        ),
      ),
    );

  return spent?.total ?? 0;
};

export const recordCall = async (
  tx: Db,
  { key, ...call }: NewCall & Pick<Row, 'asked' | 'status'>,
) =>
  oneRow(
    await tx
      .insert(agentApprovals)
      .values({
        ...call,
        id: newId(),
        agentKey: key,
        expiresAt: sql`now() + make_interval(hours => ${EXPIRES_HOURS})`,
      })
      .returning(),
  ).id;

const waiting = and(eq(agentApprovals.status, 'waiting'), gt(agentApprovals.expiresAt, sql`now()`));

/**
 * Keeps the call for a person and tells the plugin. The same call asked again for the same
 * customer while one waits is that one. False when too many wait already.
 */
export const askFirst = async (tx: Db, call: NewCall) => {
  await lock(tx, call, call.conversation);

  const open = and(inConversation(call), eq(agentApprovals.asked, true), waiting);

  const [same] = await tx
    .select({ id: agentApprovals.id })
    .from(agentApprovals)
    .where(
      and(
        open,
        eq(agentApprovals.procedure, call.procedure),
        sql`${agentApprovals.input} = ${JSON.stringify(call.input)}::jsonb`,
        sql`${agentApprovals.customerId} is not distinct from ${call.customerId}`,
        sql`${agentApprovals.portalId} is not distinct from ${call.portalId}`,
      ),
    )
    .limit(1);

  if (same) return true;

  const [now] = await tx.select({ open: count() }).from(agentApprovals).where(open);

  if ((now?.open ?? 0) >= WAITING_MAX) return false;

  const id = await recordCall(tx, { ...call, asked: true, status: 'waiting' });
  const row = await approvalOf(tx, call.plugin, id);

  await publishCoreEvents(tx, {
    type: 'core.plugin_agent.approval_requested',
    payload: PluginAgentApprovalRequested.parse({
      ...call,
      approvalId: id,
      expiresAt: row?.expiresAt.toISOString(),
    }),
  });

  return true;
};

const ServerFailure = z.object({ status: z.int().min(500) });

/** Whether the route answered for sure, or nobody knows if the change was made. */
const outcomeOf = (answer: CallAnswer): Pick<Row, 'status' | 'reason'> => {
  if (answer.ok) return { status: 'done', reason: null };

  const unsure = answer.code === 'PLUGIN_UNAVAILABLE' || ServerFailure.safeParse(answer).success;

  return { status: unsure ? 'unknown' : 'failed', reason: answer.message.slice(0, 500) };
};

const settle = (orgId: string, id: string, outcome: Pick<Row, 'status' | 'reason'>) =>
  withOrg(orgId, (tx) =>
    tx
      .update(agentApprovals)
      .set({ ...outcome, updatedAt: sql`now()` })
      .where(eq(agentApprovals.id, id)),
  );

/** Makes the kept call and keeps how it ended. */
export const settling = async (orgId: string, id: string, make: () => Promise<CallAnswer>) => {
  try {
    const answer = await make();

    await settle(orgId, id, outcomeOf(answer));

    return answer;
  } catch (error) {
    await settle(orgId, id, { status: 'unknown', reason: null });
    throw error;
  }
};

/** Ends the plugin's requests whose time ran out, and calls cut off with their server. */
export const settleOverdue = async (tx: Db, plugin: string) => {
  const own = eq(agentApprovals.plugin, plugin);

  await tx
    .update(agentApprovals)
    .set({ status: 'expired', updatedAt: sql`now()` })
    .where(
      and(own, eq(agentApprovals.status, 'waiting'), lte(agentApprovals.expiresAt, sql`now()`)),
    );
  await tx
    .update(agentApprovals)
    .set({ status: 'unknown', updatedAt: sql`now()` })
    .where(
      and(
        own,
        eq(agentApprovals.status, 'running'),
        lt(agentApprovals.updatedAt, sql`now() - make_interval(mins => ${CUT_OFF_MINUTES})`),
      ),
    );
};

export const approvalOf = async (tx: Db, plugin: string, id: string) => {
  const [row] = await tx
    .select()
    .from(agentApprovals)
    .where(
      and(
        eq(agentApprovals.id, id),
        eq(agentApprovals.plugin, plugin),
        eq(agentApprovals.asked, true),
      ),
    );

  return row;
};

export const approvalsIn = async (
  tx: Db,
  conversation: PluginAgentConversation & { plugin: string },
) => {
  await settleOverdue(tx, conversation.plugin);

  return tx
    .select()
    .from(agentApprovals)
    .where(and(inConversation(conversation), eq(agentApprovals.asked, true)))
    .orderBy(desc(agentApprovals.createdAt), desc(agentApprovals.id))
    .limit(AGENT_APPROVALS_MAX);
};

/** Moves a waiting request on, for one caller only: undefined for every other. */
export const claim = async (
  tx: Db,
  id: string,
  change: Pick<Row, 'status'> & Partial<Pick<Row, 'reason' | 'decidedBy'>>,
) => {
  const [row] = await tx
    .update(agentApprovals)
    .set({
      ...change,
      ...(change.decidedBy ? { decidedAt: sql`now()` } : {}),
      updatedAt: sql`now()`,
    })
    .where(and(eq(agentApprovals.id, id), waiting))
    .returning();

  return row;
};

/** The conversation starts afresh: what it asked about is forgotten with it. */
export const cancelWaiting = (tx: Db, conversation: PluginAgentConversation & { plugin: string }) =>
  tx
    .update(agentApprovals)
    .set({
      status: 'cancelled',
      reason: 'The conversation was started afresh',
      updatedAt: sql`now()`,
    })
    .where(and(inConversation(conversation), waiting));
