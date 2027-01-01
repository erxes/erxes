import { ASSISTANT_CHANGES_MAX, type ChangeDecision } from '@erxes/core-contract';
import {
  assistantChanges,
  assistantThreads,
  caller,
  type ChangeUndo,
  type Db,
  requestOrgId,
  withOrg,
} from '@erxes/core-db';
import { and, desc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { fail, notFound } from '~/http/errors';
import { inOrder } from '~/lib/sequence';
import { logger } from '~/logger';
import { callProcedure, mayRun, type ToolScope } from '~/modules/apiTools/calls';
import { installedPlugins } from '~/modules/apiTools/plugins';
import { refusal } from '~/modules/apiTools/results';
import { isUntouched } from '~/modules/apiTools/undo';
import { callerOf } from '../threadCaller';
import { callersThread, visibleThread } from '../threads.service';
import { allow } from './allowances.service';

const KEPT_DAYS = 30;

/** Longer than any change takes to be made, or taken back. */
const RUNS_MINUTES = 30;

const longAgo = sql`now() - make_interval(mins => ${RUNS_MINUTES})`;

const OUTCOME_MAX = 2000;

const log = logger.child({ component: 'assistant' });

/** Nobody takes it back right now: a claim that erxes went down with runs out. */
const canUndo = sql<boolean>`(${assistantChanges.status} = 'done' and ${assistantChanges.undo} is not null
  and coalesce(${assistantChanges.undoingAt} < ${longAgo}, true))`;

const columns = {
  id: assistantChanges.id,
  threadId: assistantChanges.threadId,
  title: assistantChanges.title,
  summary: assistantChanges.summary,
  effect: assistantChanges.effect,
  facts: assistantChanges.facts,
  status: assistantChanges.status,
  createdAt: assistantChanges.createdAt,
  error: sql<
    string | null
  >`case when ${assistantChanges.status} = 'failed' then ${assistantChanges.outcome} end`,
  canUndo,
};

/** The chats the member sees, and the work and workflows AI employees run for them. */
const seenThread = async (tx: Db, id: string) => {
  const [thread] = await tx
    .select({ id: assistantThreads.id, actsAs: assistantThreads.actsAs })
    .from(assistantThreads)
    .where(and(eq(assistantThreads.id, id), or(visibleThread(), callersThread())))
    .limit(1);

  if (!thread) throw notFound('Thread');

  return thread;
};

const newestFirst = [desc(assistantChanges.createdAt), desc(assistantChanges.id)];

export const listChanges = async (tx: Db, threadId: string) => {
  const thread = await seenThread(tx, threadId);

  return {
    data: await tx
      .select(columns)
      .from(assistantChanges)
      .where(eq(assistantChanges.threadId, thread.id))
      .orderBy(...newestFirst)
      .limit(ASSISTANT_CHANGES_MAX),
  };
};

const readChange = async (tx: Db, id: string) => {
  const [row] = await tx.select(columns).from(assistantChanges).where(eq(assistantChanges.id, id));

  if (!row) throw notFound('Change');

  return row;
};

const settle = async (orgId: string, id: string, values: Partial<ChangeRow>) =>
  withOrg(orgId, (tx) =>
    tx.update(assistantChanges).set(values).where(eq(assistantChanges.id, id)),
  );

type ChangeRow = typeof assistantChanges.$inferSelect;

/** An error that isn't the API's own answer: the member reads that it failed, the log why. */
const broke = (change: Pick<ChangeRow, 'id' | 'procedure'>) => (error: unknown) => {
  log.error(
    { err: error, changeId: change.id, procedure: change.procedure },
    'assistant: a change',
  );

  return refusal('ERROR', 'Something went wrong in erxes');
};

/** Runs what the member approved, as it was shown to them. */
const runApproved = async (scope: ToolScope, change: ChangeRow) => {
  let undo: ChangeUndo | null = null;

  const answer = await callProcedure(
    {
      ...scope,
      changes: {
        ask: () => Promise.resolve(null),
        made: (_, calls) => {
          undo = calls;

          return Promise.resolve();
        },
      },
    },
    change.procedure,
    change.input,
  ).catch(broke(change));

  const outcome = 'result' in answer ? JSON.stringify(answer.result ?? null) : answer.message;

  await settle(scope.orgId, change.id, {
    status: answer.ok ? 'done' : 'failed',
    outcome: outcome.slice(0, OUTCOME_MAX),
    undo,
  });
};

const scopeFor = async (orgId: string, who: ToolScope['caller']): Promise<ToolScope> => ({
  caller: who,
  orgId,
  unattended: true,
  plugins: await withOrg(orgId, installedPlugins),
  apps: true,
});

/** Decides on a change of a thread the caller was already let into. */
export const settleChange = async (
  { id, actsAs }: { id: string; actsAs: string | null },
  decision: ChangeDecision,
) => {
  const orgId = requestOrgId();
  const { userId } = caller('user');
  const scope = await scopeFor(orgId, () => callerOf(orgId, { actsAs, speaker: userId }));
  const waiting = and(eq(assistantChanges.id, id), eq(assistantChanges.status, 'waiting'));

  const [asked] = await withOrg(orgId, (tx) => tx.select().from(assistantChanges).where(waiting));

  if (asked && decision !== 'decline' && !(await mayRun(scope, asked.procedure)))
    throw fail('NOT_ALLOWED', `Your access does not include this: ${asked.summary}`);

  const change = await withOrg(orgId, async (tx) => {
    const [row] = await tx
      .update(assistantChanges)
      .set({
        status: decision === 'decline' ? 'declined' : 'approved',
        decidedBy: userId,
        decidedAt: new Date(),
      })
      .where(waiting)
      .returning();

    if (!row) throw fail('NOT_ALLOWED', 'This was decided already');

    if (decision === 'always')
      await allow(tx, { userId, agentId: actsAs, action: row.procedure, label: row.summary });

    return row;
  });

  if (change.status === 'approved') await runApproved(scope, change);

  return withOrg(orgId, (tx) => readChange(tx, id));
};

export const decideChange = async (id: string, decision: ChangeDecision) => {
  const actsAs = await withOrg(requestOrgId(), async (tx) => {
    const { threadId } = await readChange(tx, id);

    const [thread] = await tx
      .select({ actsAs: assistantThreads.actsAs })
      .from(assistantThreads)
      .where(and(eq(assistantThreads.id, threadId), visibleThread()));

    if (!thread) throw notFound('Change');

    return thread.actsAs;
  });

  return settleChange({ id, actsAs }, decision);
};

const CHANGED_SINCE = 'Someone changed it since, so it stays as it is';

/** What a call on many records answers when some of them stay as they are. */
const InPart = z.object({
  failed: z.array(z.object({ id: z.string(), reason: z.string() })).min(1),
});

/** Why a change stays, and the calls that still have to run to take it back. */
type Stays = { reason: string; calls: ChangeUndo['calls'] } | null;

const runInOrder = async (
  scope: ToolScope,
  [call, ...rest]: ChangeUndo['calls'],
): Promise<Stays> => {
  if (!call) return null;

  const answer = await callProcedure(scope, call.procedure, call.input);

  if (!('result' in answer)) return { reason: answer.message, calls: [call, ...rest] };

  const [first, ...others] = InPart.safeParse(answer.result).data?.failed ?? [];

  if (!first) return runInOrder(scope, rest);

  const ids = [first, ...others].map(({ id }) => id);

  return { reason: first.reason, calls: [{ ...call, input: { ...call.input, ids } }, ...rest] };
};

/** Null once it is taken back. */
const takeBack = async (scope: ToolScope, { calls, expected }: ChangeUndo): Promise<Stays> => {
  if (expected) {
    const now = await callProcedure(scope, expected.procedure, expected.input, 'read');

    if (!('result' in now)) return { reason: now.message, calls };

    if (!isUntouched(now.result, expected)) return { reason: CHANGED_SINCE, calls };
  }

  return runInOrder(scope, calls);
};

/**
 * Of two requests to undo one change, one gets it; null for the other. It is `undone` only once it
 * was taken back, which a second try finds by what the record holds.
 */
const claimUndo = (orgId: string, id: string) =>
  withOrg(orgId, async (tx) => {
    const [change] = await tx
      .update(assistantChanges)
      .set({ undoingAt: new Date() })
      .where(and(eq(assistantChanges.id, id), canUndo))
      .returning();

    return change?.undo ? { ...change, undo: change.undo } : null;
  });

/** Takes changes of a thread back as the member who asks, the latest first. */
export const undoChanges = async (threadId: string, changeIds: string[]) => {
  const orgId = requestOrgId();
  const me = caller('user');

  const rows = await withOrg(orgId, async (tx) => {
    const thread = await seenThread(tx, threadId);

    return tx
      .select({ id: assistantChanges.id })
      .from(assistantChanges)
      .where(
        and(
          eq(assistantChanges.threadId, thread.id),
          inArray(assistantChanges.id, changeIds),
          canUndo,
        ),
      )
      .orderBy(...newestFirst);
  });

  const scope = await scopeFor(orgId, () => Promise.resolve(me));
  const failed: { id: string; reason: string }[] = [];
  let undone = 0;

  await inOrder(rows, async ({ id }) => {
    const change = await claimUndo(orgId, id);

    if (!change) return;

    const { undo } = change;

    const stays = await takeBack(scope, undo).catch((error: unknown) => ({
      reason: broke(change)(error).message,
      calls: undo.calls,
    }));

    if (stays) {
      failed.push({ id, reason: stays.reason });
      await settle(orgId, id, { undoingAt: null, undo: { ...undo, calls: stays.calls } });
    } else {
      undone += 1;
      await settle(orgId, id, { undoingAt: null, status: 'undone' });
    }
  });

  return { undone, failed };
};

/**
 * Housekeeping (system scope): nobody undoes a change from weeks ago, and one that erxes went down
 * with is not running any more.
 */
export const sweepChanges = async (tx: Db) => {
  await tx
    .delete(assistantChanges)
    .where(lt(assistantChanges.createdAt, sql`now() - make_interval(days => ${KEPT_DAYS})`));
  await tx
    .update(assistantChanges)
    .set({ status: 'failed', outcome: 'erxes stopped while it did this: check if it happened' })
    .where(and(eq(assistantChanges.status, 'approved'), lt(assistantChanges.decidedAt, longAgo)));
};
