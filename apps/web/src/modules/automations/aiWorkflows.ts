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

/**
 * Every AI workflow, for a member who may see automations. While one runs, the list is read
 * again every few seconds, so its counts and its employee's status follow the run.
 */
export const useAiWorkflows = () =>
  useQuery({
    ...automationsQuery(),
    enabled: useCan()('automations.view'),
    select: (list) => list.data.filter(isAi),
    refetchInterval: ({ state }) =>
      state.data?.data.some((automation) => isAi(automation) && automation.stats.running > 0)
        ? 5000
        : false,
  });
