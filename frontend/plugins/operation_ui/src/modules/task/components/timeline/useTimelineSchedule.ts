import { useRef, useState } from 'react';
import { useMutation } from '@apollo/client';
import { useTranslation } from 'react-i18next';
import { useToast } from 'erxes-ui';
import { gql } from '~/gql';
import type { GetTasksQueryVariables } from '~/gql/graphql';
import type { ITask } from '@/task/types';
import { TASK_DATE_RANGE_KEYS } from '@/task/utils/dateFilters';
import { changedScheduleDates, type ScheduleDates } from './timelineDates';

export const TIMELINE_SCHEDULE_TASK = gql(`
  mutation operationTaskTimelineSchedule($_id: String!, $startDate: Date, $targetDate: Date) {
    updateTask(_id: $_id, startDate: $startDate, targetDate: $targetDate) {
      __typename
      _id
      startDate
      targetDate
      cycleId
    }
  }
`);

export const useTimelineSchedule = () => {
  const { t } = useTranslation('operation');
  const { toast } = useToast();
  const [mutate, { client }] = useMutation(TIMELINE_SCHEDULE_TASK);
  const pendingRef = useRef(new Set<string>());
  const [pending, setPending] = useState<Set<string>>(() => new Set());
  const save = async (task: ITask, dates: ScheduleDates): Promise<boolean> => {
    if (pendingRef.current.has(task._id)) return false;
    const changes = changedScheduleDates(task, dates);
    if (!Object.keys(changes).length) return true;
    pendingRef.current.add(task._id);
    setPending(new Set(pendingRef.current));
    try {
      const { data } = await mutate({
        variables: { _id: task._id, ...changes },
        optimisticResponse: {
          updateTask: {
            __typename: 'Task',
            _id: task._id,
            cycleId: task.cycleId,
            ...dates,
          },
        },
      });
      // Changing a deadline can also move the task to another cycle.
      const cycleChanged = data?.updateTask?.cycleId !== task.cycleId;
      // List queries surface their own refresh errors. The dates are already saved.
      void client
        .refetchQueries({
          include: 'active',
          onQueryUpdated: (query) => {
            if (query.queryName !== 'GetTasks') return false;
            const { filter }: GetTasksQueryVariables = query.variables ?? {};
            return (
              !!filter &&
              Boolean(
                (cycleChanged && (filter.cycleId || filter.cycleFilter)) ||
                  TASK_DATE_RANGE_KEYS.some((key) => filter[key] != null),
              )
            );
          },
        })
        .catch(() => undefined);
      toast({
        title: t('timeline-saved', { defaultValue: 'Task dates updated' }),
        variant: 'success',
      });
      return true;
    } catch (error) {
      toast({
        title: t('timeline-save-error', {
          defaultValue: 'Could not update task dates',
        }),
        description: error instanceof Error ? error.message : undefined,
        variant: 'destructive',
      });
      return false;
    } finally {
      pendingRef.current.delete(task._id);
      setPending(new Set(pendingRef.current));
    }
  };
  return { save, pending };
};
