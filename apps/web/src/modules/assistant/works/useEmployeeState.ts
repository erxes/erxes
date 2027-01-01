import { aiStepOf, useAiWorkflows } from '~/modules/automations/aiWorkflows';
import { useWriterIds } from '~/modules/chat/typing';
import { useCurrentWorks } from './useGivenWorks';

/** What an AI employee does now, the most pressing first; its routines are its active workflows. */
export interface EmployeeState {
  dot: 'needs' | 'working' | 'scheduled' | null;
  routines: number;
  routineNames: string[];
  nextRunAt: string | null;
  runningCount: number;
  /** While either list loads or fails, a null `dot` says nothing about the employee. */
  loading: boolean;
  error: Error | null;
}

const earliest = (dates: (string | null)[]) =>
  dates
    .filter((value): value is string => value !== null)
    .toSorted()
    .at(0) ?? null;

/** Reads any AI employee's state by its user id. */
export const useEmployeeState = () => {
  const given = useCurrentWorks();
  const automations = useAiWorkflows();
  const writers = useWriterIds();
  const works = given.data ?? [];
  const workflows = automations.data ?? [];
  const loading = given.isLoading || automations.isLoading;
  const error = given.error ?? automations.error;

  return (userId: string): EmployeeState => {
    const mine = works.filter((work) => work.agentId === userId);
    const own = workflows.filter((workflow) => aiStepOf(workflow)?.agentId === userId);
    const active = own.filter((workflow) => workflow.status === 'active');
    const routines = active.length;
    const routineNames = active.map((workflow) => workflow.name);
    const nextRunAt = earliest(active.map((workflow) => workflow.nextRunAt));
    const runningCount = own.reduce((sum, workflow) => sum + workflow.stats.running, 0);

    const state = { routines, routineNames, nextRunAt, runningCount, loading, error };

    if (mine.some((work) => work.status === 'needs_you')) return { dot: 'needs', ...state };

    const busy =
      mine.some((work) => work.status === 'working') ||
      runningCount > 0 ||
      writers.includes(userId);

    if (busy) return { dot: 'working', ...state };

    return { dot: routines > 0 ? 'scheduled' : null, ...state };
  };
};
