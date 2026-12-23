import { aiStepOf, useAiWorkflows } from '~/modules/automations/aiWorkflows';
import { useCurrentWorks } from './useGivenWorks';

/** What an AI employee does now, the most pressing first; its routines are its active workflows. */
export interface EmployeeState {
  dot: 'needs' | 'working' | 'scheduled' | null;
  routines: number;
}

/** Reads any AI employee's state by its user id. */
export const useEmployeeState = () => {
  const works = useCurrentWorks().data ?? [];
  const workflows = useAiWorkflows().data ?? [];

  return (userId: string): EmployeeState => {
    const mine = works.filter((work) => work.agentId === userId);
    const own = workflows.filter((workflow) => aiStepOf(workflow)?.agentId === userId);
    const routines = own.filter((workflow) => workflow.status === 'active').length;

    if (mine.some((work) => work.status === 'needs_you')) return { dot: 'needs', routines };

    const working =
      mine.some((work) => work.status === 'working') ||
      own.some((workflow) => workflow.stats.running > 0);

    if (working) return { dot: 'working', routines };

    return { dot: routines > 0 ? 'scheduled' : null, routines };
  };
};
