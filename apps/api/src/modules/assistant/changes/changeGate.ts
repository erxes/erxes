import { ROOT_CONVERSATION_ID } from '@earendil-works/pi-durable';
import { assistantChanges, assistantWorks, type Db, newId, withOrg } from '@erxes/core-db';
import { and, eq, type SQL } from 'drizzle-orm';
import type { AgentScope } from '~/modules/agents/agent';
import type { AgentToolCall } from '~/modules/agents/tool';
import type { ChangeSource } from '~/modules/apiTools/agentTools';
import { factsOf } from '~/modules/apiTools/facts';
import type { ChangeGate } from '~/modules/apiTools/gate';
import { refusal } from '~/modules/apiTools/results';
import { asksFirst, type Change } from '~/modules/apiTools/undo';
import { type Thread, threadOf } from '../threadCaller';
import { startedByWorkflow } from '../tools/workflowRun';
import { announce, moved } from '../works/works.service';
import { turnOf, workingOn } from '../works/workTurn';
import { isAllowed } from './allowances.service';
import { APPROVAL_OPTIONS } from './approval';

const TITLE_MAX = 200;

const WAITING = {
  chat: 'Not done yet: the member sees this change with Approve, Always allow and Decline. Say so in a few words and end your turn without calling it again; what they decide comes as the next message.',
  work: 'Not done yet: your team sees this change and approves or declines it. End your turn now without calling it again; what they decide comes as the next message.',
};

const ALONE =
  'Nobody can take this back, so a person approves it first: call it yourself with callApi, not from a program or a subagent. When there are many of one kind, call one: the member can then always allow it, and a program may do the rest.';

const DECIDES_ELSEWHERE =
  'Not done: your team is deciding on something else of yours first. End your turn now; call this again once they answered.';

/** Who decides: the team on a record's work, the member in a chat, nobody when it runs by itself. */
const deciderOf = async ({ workId, background, channelId }: Thread, call: AgentToolCall) => {
  if (workId) return 'work';

  const chats = !background || channelId !== null;

  return chats && !(await startedByWorkflow(call)) ? 'chat' : null;
};

type NewChange = typeof assistantChanges.$inferInsert & { summary: string };

const waitingLike = async (tx: Db, { threadId, procedure, input }: NewChange) => {
  const [same] = await tx
    .select({ id: assistantChanges.id })
    .from(assistantChanges)
    .where(
      and(
        eq(assistantChanges.threadId, threadId),
        eq(assistantChanges.status, 'waiting'),
        eq(assistantChanges.procedure, procedure),
        eq(assistantChanges.input, input),
      ),
    )
    .limit(1);

  return same?.id;
};

/** The work asks the team, unless it waits for another answer or went on without this turn. */
const askOnWork = async (tx: Db, on: SQL | undefined, change: NewChange) => {
  const { id, effect, facts, title, summary } = change;

  if (!effect) return false;

  const [row] = await tx
    .update(assistantWorks)
    .set({
      status: 'needs_you',
      question: {
        text: title ?? summary,
        options: [...APPROVAL_OPTIONS],
        approval: { changeId: id, effect, facts: facts ?? [] },
      },
      ...moved(),
    })
    .where(on)
    .returning();

  if (row) await announce(tx, row, 'needs_you');

  return row !== undefined;
};

/** What an agent changes in the thread: the member decides on some of it, and can undo the rest. */
export const changeGate =
  (scope: AgentScope) =>
  (call: AgentToolCall, { title, program }: ChangeSource): ChangeGate => {
    const rowOf = ({ entry, input }: Change, { speaker }: Thread) => ({
      id: newId(),
      threadId: scope.key,
      userId: speaker,
      procedure: entry.name,
      input,
      title: title?.slice(0, TITLE_MAX) || null,
      summary: entry.summary,
    });

    return {
      ask: async (change) => {
        const thread = await threadOf(scope);
        const decider = await deciderOf(thread, call);

        if (!decider) return null;

        if (await withOrg(scope.orgId, (tx) => isAllowed(tx, thread, change.entry.name)))
          return null;

        if (program || call.api.conversationId !== ROOT_CONVERSATION_ID)
          return refusal('NEEDS_APPROVAL', ALONE);

        const row: NewChange = {
          ...rowOf(change, thread),
          effect: asksFirst(change),
          facts: await factsOf(change),
          status: 'waiting',
        };

        const on = thread.workId ? workingOn(thread.workId, await turnOf(call)) : undefined;

        return withOrg(scope.orgId, async (tx) => {
          const same = await waitingLike(tx, row);

          if (!same) {
            if (on && !(await askOnWork(tx, on, row)))
              return refusal('NEEDS_APPROVAL', DECIDES_ELSEWHERE);

            await tx.insert(assistantChanges).values(row);
          }

          return refusal('WAITING_FOR_APPROVAL', WAITING[decider], { changeId: same ?? row.id });
        });
      },
      made: async (change, undo) => {
        const thread = await threadOf(scope);

        await withOrg(scope.orgId, (tx) =>
          tx.insert(assistantChanges).values({ ...rowOf(change, thread), status: 'done', undo }),
        );
      },
    };
  };
