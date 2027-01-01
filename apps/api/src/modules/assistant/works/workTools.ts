import { AssistantWorkQuestion } from '@erxes/core-contract';
import { assistantWorks, withOrg } from '@erxes/core-db';
import { ASSISTANT_WORK_OUTCOMES } from '@erxes/core-db/assistantEnums';
import { z } from 'zod';
import { agentTool } from '~/modules/agents/tool';
import type { Denial } from '~/modules/apiTools/calls';
import { permissionCatalog } from '~/modules/roles/roles.service';
import { announce, moved } from './works.service';
import { turnOf, workingOn } from './workTurn';

const Steps = z.object({
  steps: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(120).describe('A short step, such as "Read the logs"'),
        done: z.boolean().describe('True only when a tool result showed it happened'),
        skipped: z
          .boolean()
          .optional()
          .describe('True when the step was left undone: not needed, or it could not be done'),
      }),
    )
    .min(1)
    .max(12)
    .describe('The whole plan each time, in order, with the finished steps done'),
});

const Question = AssistantWorkQuestion.omit({ approval: true }).extend({
  text: AssistantWorkQuestion.shape.text.describe('One short question, such as "Merge the fix?"'),
  options: AssistantWorkQuestion.shape.options.describe('2 to 4 short answers to press'),
  permission: z
    .string()
    .optional()
    .describe(
      'The permission action a person needs to approve, such as "operation.task.update"; leave it out when anyone who sees the record may answer',
    ),
});

const Finish = z.object({
  outcome: z
    .enum(ASSISTANT_WORK_OUTCOMES)
    .describe(
      'done: everything the record asks for happened and tool results showed it. partly: some of it is left. not_done: nothing of what it asks for happened, such as when your access does not reach it',
    ),
  summary: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .describe(
      'What happened and what is left, in a few short lines. Only what tool results showed',
    ),
});

const STATUS_OF = { done: 'done', partly: 'partial', not_done: 'blocked' } as const;

/** Its team answered, sent the work back or stopped it while this turn still ran. */
const WENT_ON = { saved: false, next: 'This work went on without this turn. End your turn now.' };

/** The tools a turn on an assigned record gets: its plan, a question for the team, its outcome. */
interface Turn {
  lastDenial: () => Denial | undefined;
  permissions: () => Promise<readonly string[]>;
}

export const workTools = (orgId: string, workId: string, turn: Turn) => [
  agentTool({
    name: 'reportSteps',
    description:
      'Show the plan of the record you were assigned, and tick steps off as you finish them. Send the whole list each time.',
    input: Steps,
    execute: async ({ steps }, call) => {
      const on = workingOn(workId, await turnOf(call));

      const rows = await withOrg(orgId, (tx) =>
        tx
          .update(assistantWorks)
          .set({ steps, updatedAt: new Date() })
          .where(on)
          .returning({ id: assistantWorks.id }),
      );

      return rows.length ? { shown: steps.length } : WENT_ON;
    },
  }),
  agentTool({
    name: 'askTeam',
    description:
      'Ask your team to decide or approve a step of the record you were assigned. They answer by pressing one of the options; your turn ends here and the answer comes as the next message.',
    input: Question,
    terminate: true,
    execute: async (question, call) => {
      const on = workingOn(workId, await turnOf(call));

      return withOrg(orgId, async (tx) => {
        const known = (await permissionCatalog(tx)).map((entry) => entry.action);

        if (question.permission && !known.includes(question.permission))
          throw new Error(
            `There is no permission "${question.permission}". Leave it out, or use one the role editor lists`,
          );

        const [row] = await tx
          .update(assistantWorks)
          .set({ status: 'needs_you', question, ...moved() })
          .where(on)
          .returning();

        if (!row) return WENT_ON;

        await announce(tx, row, 'needs_you');

        return { asked: true, next: 'End your turn now; the answer comes as the next message.' };
      });
    },
  }),
  agentTool({
    name: 'finishWork',
    description:
      'End your work on the assigned record and say how it went. A search that finds nothing proves nothing when your access may not reach those records. Your turn ends here.',
    input: Finish,
    terminate: true,
    execute: async ({ outcome, summary }, call) => {
      const on = workingOn(workId, await turnOf(call));
      const visibleWith = [...(await turn.permissions())];

      const rows = await withOrg(orgId, (tx) =>
        tx
          .update(assistantWorks)
          .set({
            status: STATUS_OF[outcome],
            result: summary,
            denied: outcome === 'done' ? null : (turn.lastDenial() ?? null),
            visibleWith,
            ...moved(),
          })
          .where(on)
          .returning({ id: assistantWorks.id }),
      );

      return rows.length ? { finished: outcome } : WENT_ON;
    },
  }),
];
