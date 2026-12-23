import type { Automation } from '@erxes/core-contract';
import { paths } from '~/lib/paths';
import { useAgents } from '~/modules/settings/agents/useTeamAgent';
import { aiStepOf } from './aiWorkflows';

/** Finds the AI employee an AI workflow gives its work to; its page lists the workflow. */
export const useWorkflowOwner = () => {
  const agents = useAgents().data;

  return (workflow: Pick<Automation, 'definition'>) => {
    const agentId = aiStepOf(workflow)?.agentId;

    return agentId ? agents?.find((agent) => agent.userId === agentId) : undefined;
  };
};

/** Where an AI employee's workflow is listed: its page, or home when the member cannot see it. */
export const workflowsPath = (owner: { id: string } | undefined) =>
  owner ? paths.aiTeam.tab(owner.id, 'workflows') : paths.home;
