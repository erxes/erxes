import { aiStepOf, useAiWorkflows } from '~/modules/automations/aiWorkflows';
import { useCurrentWorks } from './useGivenWorks';

/** What an AI employee does now, the most pressing first; its routines are its active workflows. */
export interface EmployeeState {
  dot: 'needs' | 'working' | 'scheduled' | null;
  routines: number;
  routineNames: string[];
  nextRunAt: string | null;
  runningCount: number;
}

const earliest = (dates: (string | null)[]) =>
  dates
    .filter((value): value is string => value !== null)
    .toSorted()
    .at(0) ?? null;

/** Reads any AI employee's state by its user id. */
export const useEmployeeState = () => {
  const works = useCurrentWorks().data ?? [];
  const workflows = useAiWorkflows().data ?? [];

  return (userId: string): EmployeeState => {
    const mine = works.filter((work) => work.agentId === userId);
    const own = workflows.filter((workflow) => aiStepOf(workflow)?.agentId === userId);
    const active = own.filter((workflow) => workflow.status === 'active');
    const routines = active.length;
    const routineNames = active.map((workflow) => workflow.name);
    const nextRunAt = earliest(active.map((workflow) => workflow.nextRunAt));
    const runningCount = own.reduce((sum, workflow) => sum + workflow.stats.running, 0);

    if (mine.some((work) => work.status === 'needs_you'))
      return { dot: 'needs', routines, routineNames, nextRunAt, runningCount };

    const working = mine.some((work) => work.status === 'working') || runningCount > 0;

    if (working) return { dot: 'working', routines, routineNames, nextRunAt, runningCount };

    return {
      dot: routines > 0 ? 'scheduled' : null,
      routines,
      routineNames,
      nextRunAt,
      runningCount,
    };
  };
};
