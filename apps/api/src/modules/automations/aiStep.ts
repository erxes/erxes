import { caller, type Db } from '@erxes/core-db';
import type { AutomationStep } from '@erxes/core-contract';
import { MEMBER_ENTRY } from '~/modules/assistant/names';
import { teamAgentOf } from '~/modules/assistant/teamAgent';
import { askTeamAgent } from '~/modules/assistant/teamAgentTask';
import { text } from './actions/context';
import { tellFinished } from './aiNotice';
import type { RunContext } from './runs';
import { renderInput } from './stepInput';

export type AiStep = Extract<AutomationStep, { type: 'ai' }>;

const MAX_START = 4000;

const startedBy = (context: RunContext) => {
  const facts = JSON.stringify({ event: context.event, subject: context.subject });

  return facts.length > MAX_START ? `${facts.slice(0, MAX_START)}…` : facts;
};

const unattended = (workflow: string, goal: string, context: RunContext) => {
  const task = goal.trim() || 'Follow your instructions for what started this.';

  return `The AI workflow "${workflow}" started this on its own: nobody is there to answer a question or fill a form. Do it with what you can look up and your tools, and deliver what it asks for.\n\nWhat started it: ${startedBy(context)}\n\n${task}`;
};

export const aiProblems = async (client: Db, steps: AutomationStep[]) => {
  const [step] = steps;

  if (step?.type !== 'ai') return [];

  if (!step.agentId) return ['Choose an AI employee'];

  return (await teamAgentOf(client, step.agentId))
    ? []
    : ['The AI employee is not on the team any more. Choose another one'];
};

export const aiGoal = async (tx: Db, step: AiStep, context: RunContext) =>
  text((await renderInput(tx, { goal: step.goal }, context)).goal) ?? step.goal;

export const askEmployee = async (
  orgId: string,
  workflow: { id: string; name: string },
  step: AiStep,
  goal: string,
  context: RunContext,
) => {
  const task = goal.trim();
  const { userId } = caller('user');

  const { answer, link, threadId } = await askTeamAgent(orgId, userId, {
    agentId: step.agentId,
    title: workflow.name,
    purpose: 'workflow',
    content: unattended(workflow.name, task, context),
    entry: {
      kind: MEMBER_ENTRY,
      data: [
        { type: 'data-automation', data: workflow },
        ...(task ? [{ type: 'text' as const, text: task }] : []),
      ],
    },
  });

  await tellFinished(orgId, userId, { workflow, agentId: step.agentId, threadId, link, answer });

  return { answer, link, threadId };
};
