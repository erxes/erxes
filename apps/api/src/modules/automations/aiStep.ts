import { caller, type Db, withOrg } from '@erxes/core-db';
import type { AutomationStep } from '@erxes/core-contract';
import { localDateTime, orgTimezone } from '~/lib/orgTime';
import { employeeLink } from '~/modules/agents/links';
import { MEMBER_ENTRY } from '~/modules/assistant/names';
import { teamAgentOf } from '~/modules/assistant/teamAgent';
import { askTeamAgent } from '~/modules/assistant/teamAgentTask';
import { lastDirectFromAgent, postDirectFromAgent } from '~/modules/chat/agentReply';
import { chatLink } from '~/modules/chat/names';
import { text } from './actions/context';
import { tellFinished } from './aiNotice';
import type { RunContext } from './runs';
import { renderInput } from './stepInput';

export type AiStep = Extract<AutomationStep, { type: 'ai' }>;

const MAX_START = 4000;

const startedBy = (context: RunContext) => {
  if (!context.event && !context.subject) return null;

  const facts = JSON.stringify({ event: context.event, subject: context.subject });

  return facts.length > MAX_START ? `${facts.slice(0, MAX_START)}…` : facts;
};

const unattended = (
  workflow: string,
  goal: string,
  context: RunContext,
  previous: { body: string; createdAt: Date } | null,
  timeZone: string,
) => {
  const task = goal.trim() || 'Follow your instructions for what started this.';
  const trigger = startedBy(context);

  return [
    `The AI workflow "${workflow}" ran automatically; nobody is here to answer questions.`,
    `Your reply is posted straight into the member's direct chat under a "${workflow}" divider, so do not repeat the workflow name as a title or prefix. Give the bottom line right away in 1–2 sentences (what you did or found, and what changed since your last update if anything). Keep the whole message brief — around 2–4 short lines, or up to 5 tight bullets with inline [[ref:...]] links when specific records matter.`,
    'Write like a concise teammate in chat, not a formal report: no Markdown tables, no headings, no empty or zero-count rows, no <a2ui> blocks, no createArtifact files, and no boilerplate disclaimers ("I only read records", "Coverage: full", "no prior run to compare"). The member can reply right in this chat if they want the full list or details.',
    ...(trigger ? [`Trigger data: ${trigger}`] : []),
    ...(previous
      ? [
          `Your previous update in this chat (${localDateTime(timeZone, previous.createdAt)} ${timeZone}):\n${previous.body}`,
        ]
      : []),
    task,
  ].join('\n\n');
};

/** Plain Markdown for team chat: strips any `<a2ui>` block the model wrote despite instructions. */
const chatBodyOf = (answer: string, workflow: string) =>
  answer
    .replaceAll(/<a2ui>[\s\S]*?(?:<\/a2ui>|$)/g, '')
    .replaceAll(/\n{3,}/g, '\n\n')
    .trim() || `The "${workflow}" workflow finished.`;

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

  const previous = await lastDirectFromAgent(orgId, step.agentId);
  const timeZone = await withOrg(orgId, orgTimezone);

  const { answer, link, threadId, employeeId } = await askTeamAgent(orgId, userId, {
    agentId: step.agentId,
    title: workflow.name,
    panel: false,
    content: unattended(workflow.name, task, context, previous, timeZone),
    entry: {
      kind: MEMBER_ENTRY,
      data: [
        { type: 'data-automation', data: workflow },
        ...(task ? [{ type: 'text' as const, text: task }] : []),
      ],
    },
  });

  const body = chatBodyOf(answer, workflow.name);
  const posted = await postDirectFromAgent(orgId, step.agentId, body, workflow);
  const target = employeeId ? employeeLink(employeeId) : posted ? chatLink(posted.channelId) : link;

  await tellFinished(orgId, userId, {
    workflow,
    agentId: step.agentId,
    threadId,
    link: target,
    answer: body,
    channelId: posted?.channelId,
    messageId: posted?.messageId,
  });

  return {
    answer: body,
    link: target,
    threadId,
    ...(posted ? { channelId: posted.channelId, messageId: posted.messageId } : {}),
  };
};
