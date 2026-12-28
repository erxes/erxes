import type { Automation } from '@erxes/core-contract';
import { useQuery } from '@tanstack/react-query';
import { useCan } from '~/modules/auth/session';
import { automationsQuery } from './automationQueries';

const isAi = (automation: Automation) => automation.kind === 'ai';

/** The step that gives an AI workflow's work to an AI employee; `agentId` is its user id. */
export const aiStepOf = ({ definition }: Pick<Automation, 'definition'>) =>
  definition.steps.find((step) => step.type === 'ai');

/** On the Automations page: a flow, or an AI workflow no AI employee was picked for yet. */
export const isOnAutomationsPage = (automation: Pick<Automation, 'kind' | 'definition'>) =>
  automation.kind === 'flow' || !aiStepOf(automation)?.agentId;

const RUNNING_EVERY_MS = 5000;

const WAITING_EVERY_MS = 60 * 60_000;

/** Every few seconds while a workflow runs or is due, else once the next one is due. */
const readAgainIn = (workflows: Automation[]) => {
  if (workflows.some(({ stats }) => stats.running > 0)) return RUNNING_EVERY_MS;

  const due = workflows.flatMap(({ nextRunAt }) => (nextRunAt ? [Date.parse(nextRunAt)] : []));

  // A timer can't wait for weeks, so a far run is waited for an hour at a time.
  return due.length > 0
    ? Math.min(Math.max(Math.min(...due) - Date.now(), RUNNING_EVERY_MS), WAITING_EVERY_MS)
    : false;
};

/**
 * Every AI workflow, for a member who may see automations. The list is read again as they run
 * and fall due, so its counts, next runs and its employee's status follow them.
 */
export const useAiWorkflows = () =>
  useQuery({
    ...automationsQuery(),
    enabled: useCan()('automations.view'),
    select: (list) => list.data.filter(isAi),
    refetchInterval: ({ state }) => readAgainIn(state.data?.data.filter(isAi) ?? []),
  });
