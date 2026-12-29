import { caller, type Db, withOrg } from '@erxes/core-db';
import type { AutomationStep } from '@erxes/core-contract';
import { localDateTime, orgTimezone } from '~/lib/orgTime';
import { employeeLink } from '~/modules/agents/links';
import { MEMBER_ENTRY } from '~/modules/assistant/names';
import { teamAgentOf } from '~/modules/assistant/teamAgent';
import { askTeamAgent } from '~/modules/assistant/teamAgentTask';
import { safeUiBody } from '~/modules/assistant/ui';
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
    `Your reply is posted straight into the member's direct chat under a "${workflow}" divider, so do not repeat the workflow name as a title or prefix. Give the bottom line right away in 1–2 sentences (what you did or found, and what changed since your last update if anything).`,
    'Whenever the update has metrics, items, comparisons, trends, statuses or highlights, show them cleanly in one <a2ui> block (Stat, Table, Chart, Badge, Callout, Card, Tabs, Video, Suggestions) instead of walls of Markdown bullets or Markdown tables. Keep text inside every A2UI component minimal: short labels, compact cells, zero prose notes, zero disclaimers ("I only read records", "Coverage: full", "no prior run to compare"), and zero instructions telling the member how to tap controls. Skip empty or zero-count rows and never call createArtifact. The member can click a Suggestion or reply in chat for more detail.',
    ...(trigger ? [`Trigger data: ${trigger}`] : []),
    ...(previous
      ? [
          `Your previous update in this chat (${localDateTime(timeZone, previous.createdAt)} ${timeZone}):\n${previous.body}`,
        ]
      : []),
    task,
  ].join('\n\n');
};

/** Keeps valid `<a2ui>` blocks for direct chat and strips malformed ones as a safe fallback. */
const chatBodyOf = (answer: string, workflow: string) =>
  safeUiBody(answer) || `The "${workflow}" workflow finished.`;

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
