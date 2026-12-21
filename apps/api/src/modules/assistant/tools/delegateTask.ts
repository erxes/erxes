import { type Db, withOrg } from '@erxes/core-db';
import { notFound } from '~/http/errors';
import { agentTool } from '~/modules/agents/tool';
import { MEMBER_ENTRY } from '../names';
import { askTeamAgent } from '../teamAgentTask';
import { senderOf, senderPart, senderText } from '../threadMembers.service';
import { asMember, clipped, faceOf, type TeamScope } from './aiTeam';
import { employeeThread } from './employeeThreads';
import { hires, WorkerInput, workerOf, workerPreview } from './hireEmployee';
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
  confirmed: z
    .boolean()
    .optional()
    .describe(
      'true only after the member pressed the confirming Button for this employee and this task, or approved it in chat. Left out: nothing is sent, and the answer is what to confirm',
    ),
});

type Handoff = z.infer<typeof DelegateInput>;

const CONFIRM_FIRST =
  'Nothing is sent or hired yet. Show one Ask with a Callout naming the employee and holding this exact task, and one primary Button "Send to <employee>" with Event "confirm_delegate". End your reply there. Call delegateTask again with the same input and confirmed: true only after the member presses it or approves in chat.';

const handed = (task: string) =>
  `The member's personal assistant gives you this task for them. Do it now with your tools and answer with the result; nobody is there to answer a question or fill a form.\n\n${task}`;

const previewOf = async (tx: Db, { title, task, threadId, agentId, newEmployee }: Handoff) => {
  const { employee, willHire } = await workerPreview(tx, { agentId, newEmployee });

  if (threadId) {
    if (willHire) throw notFound('Thread');

    await employeeThread(tx, threadId, employee.userId);
  }

  return {
    ok: false as const,
    needsConfirmation: true as const,
    employee,
    title,
    task,
    threadId: threadId ?? null,
    willHire,
    next: CONFIRM_FIRST,
  };
};

const sendTo = async (
  orgId: string,
  userId: string,
  { title, task, threadId, agentId, newEmployee }: Handoff,
  signal: AbortSignal | undefined,
) => {
  const { employee, sender } = await withOrg(orgId, async (tx) => {
    const found = await workerOf(tx, { agentId, newEmployee });

    if (threadId) await employeeThread(tx, threadId, found.userId);

    return { employee: found, sender: await senderOf(tx, userId) };
  });

  const done = await askTeamAgent(orgId, userId, {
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
};

/** The assistant has an AI employee do a task now for the member, in a chat the team shares. */
export const delegateTask = (team: TeamScope) =>
  agentTool({
    name: 'delegateTask',
    description:
      'Has an AI employee do a task once, now, and waits for its answer. It runs in a chat with that employee, which link opens and every member of the team can read: leave out what the member keeps private. Name the fitting employee from listAiTeam in agentId, or hire a specialist with newEmployee in the same call. The first call, without confirmed, sends nothing and answers needsConfirmation with what to show the member; the call with confirmed: true sends it. Use scheduleTask for work that repeats.',
    input: DelegateInput,
    outputLimits: { maxBytes: 256 * 1024 },
    execute: (handoff, { signal }) =>
      asMember(team, hires(handoff) ? ['assistant.manage'] : [], async ({ userId }) =>
        handoff.confirmed
          ? sendTo(team.orgId, userId, handoff, signal)
          : withOrg(team.orgId, (tx) => previewOf(tx, handoff)),
      ),
  });
