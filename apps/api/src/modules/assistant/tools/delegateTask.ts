import { withOrg } from '@erxes/core-db';
import { agentTool } from '~/modules/agents/tool';
import { MEMBER_ENTRY } from '../names';
import { askTeamAgent } from '../teamAgentTask';
import { senderOf, senderPart, senderText } from '../threadMembers.service';
import { asMember, clipped, faceOf, type TeamScope } from './aiTeam';
import { employeeThread } from './employeeThreads';
import { hires, WorkerInput, workerOf } from './hireEmployee';
import { z } from 'zod';

const ANSWER_MAX = 20_000;

const DelegateInput = WorkerInput.extend({
  title: z.string().trim().min(1).max(120).describe('The chat’s title, a few words'),
  task: z
    .string()
    .trim()
    .min(1)
    .max(20_000)
    .describe(
      'The whole task: what to do, with the ids, dates and limits it needs, and what to answer. The employee has not read this chat',
    ),
  threadId: z
    .string()
    .max(64)
    .optional()
    .describe('A chat of that employee to go on in, from listAiTeam or readEmployeeSessions'),
});

const handed = (task: string) =>
  `The member's personal assistant gives you this task for them. Do it now with your tools and answer with the result; nobody is there to answer a question or fill a form.\n\n${task}`;

/** The assistant has an AI employee do a task now for the member, in a chat the team shares. */
export const delegateTask = (team: TeamScope) =>
  agentTool({
    name: 'delegateTask',
    description:
      'Has an AI employee do a task once, now, and waits for its answer. It runs in a chat with that employee, which link opens and every member of the team can read: leave out what the member keeps private. Name the fitting employee from listAiTeam in agentId, or hire a specialist with newEmployee in the same call, without asking the member to confirm. Use scheduleTask for work that repeats.',
    input: DelegateInput,
    outputLimits: { maxBytes: 256 * 1024 },
    execute: ({ title, task, threadId, ...worker }, { signal }) =>
      asMember(team, hires(worker) ? ['assistant.manage'] : [], async ({ userId }) => {
        const { employee, sender } = await withOrg(team.orgId, async (tx) => {
          const found = await workerOf(tx, worker);

          if (threadId) await employeeThread(tx, threadId, found.userId);

          return { employee: found, sender: await senderOf(tx, userId) };
        });

        const done = await askTeamAgent(team.orgId, userId, {
          agentId: employee.userId,
          title,
          content: `${senderText(sender)}\n${handed(task)}`,
          entry: { kind: MEMBER_ENTRY, data: [senderPart(sender), { type: 'text', text: task }] },
          threadId,
          fromMember: true,
          signal,
        });

        return {
          ok: true as const,
          employee: { ...faceOf(employee), created: employee.created },
          threadId: done.threadId,
          link: done.link,
          answer: clipped(done.answer, ANSWER_MAX),
        };
      }),
  });
