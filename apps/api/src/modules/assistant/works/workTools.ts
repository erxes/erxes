import { AssistantWorkQuestion } from '@erxes/core-contract';
import { assistantWorks, withOrg } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { agentTool } from '~/modules/agents/tool';
import { permissionCatalog } from '~/modules/roles/roles.service';
import { announce } from './works.service';

const Steps = z.object({
  steps: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(120).describe('A short step, such as "Read the logs"'),
        done: z.boolean(),
      }),
    )
    .min(1)
    .max(12)
    .describe('The whole plan each time, in order, with the finished steps done'),
});

const Question = AssistantWorkQuestion.extend({
  text: AssistantWorkQuestion.shape.text.describe('One short question, such as "Merge the fix?"'),
  options: AssistantWorkQuestion.shape.options.describe('2 to 4 short answers to press'),
  permission: z
    .string()
    .optional()
    .describe(
      'The permission action a person needs to approve, such as "operation.task.update"; leave it out when anyone who sees the record may answer',
    ),
});

const working = (workId: string) =>
  and(eq(assistantWorks.id, workId), eq(assistantWorks.status, 'working'));

/** The tools a turn on an assigned record gets: its plan, and a question for the team. */
export const workTools = (orgId: string, workId: string) => [
  agentTool({
    name: 'reportSteps',
    description:
      'Show the plan of the record you were assigned, and tick steps off as you finish them. Send the whole list each time.',
    input: Steps,
    execute: async ({ steps }) => {
      await withOrg(orgId, (tx) =>
        tx.update(assistantWorks).set({ steps, updatedAt: new Date() }).where(working(workId)),
      );

      return { shown: steps.length };
    },
  }),
  agentTool({
    name: 'askTeam',
    description:
      'Ask your team to decide or approve a step of the record you were assigned. They answer by pressing one of the options; your turn ends here and the answer comes as the next message.',
    input: Question,
    terminate: true,
    execute: async (question) =>
      withOrg(orgId, async (tx) => {
        const known = (await permissionCatalog(tx)).map((entry) => entry.action);

        if (question.permission && !known.includes(question.permission))
          throw new Error(
            `There is no permission "${question.permission}". Leave it out, or use one the role editor lists`,
          );

        const [row] = await tx
          .update(assistantWorks)
          .set({ status: 'needs_you', question, updatedAt: new Date() })
          .where(working(workId))
          .returning();

        if (row) await announce(tx, row, 'needs_you');

        return { asked: true, next: 'End your turn now; the answer comes as the next message.' };
      }),
  }),
];
