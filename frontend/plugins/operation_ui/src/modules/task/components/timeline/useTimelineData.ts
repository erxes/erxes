import { useQuery } from '@apollo/client';
import { useMemo } from 'react';
import { EnumCursorDirection } from 'erxes-ui';
import { useTasks } from '@/task/hooks/useGetTasks';
import { GET_PROJECTS_INLINE } from '@/project/graphql/queries/getProjects';
import { compactList, mergeCursorList } from '@/operation/utils/cursorList';
import type { ITaskFilter } from '~/gql/graphql';
import { useCompleteTimelinePages } from './useCompleteTimelinePages';

// A status or date edit must not move a record across a cursor mid-load.
const TIMELINE_PAGE = {
  limit: 100,
  cursor: '',
  direction: 'forward',
  orderBy: { _id: 1 },
} as const;

// A live creation can arrive before the query page containing the same record.
const uniqueRecords = <T extends { _id: string }>(records: T[] = []): T[] => {
  const ids = new Set<string>();
  return records.filter(({ _id }) => {
    if (ids.has(_id)) return false;
    ids.add(_id);
    return true;
  });
};

export const useTimelineData = (
  filter: ITaskFilter,
  projectId?: string,
  groupByProject = true,
) => {
  const result = useTasks({
    variables: { ...filter, ...TIMELINE_PAGE },
    completeIdOrderedList: true,
    notifyOnNetworkStatusChange: true,
  });
  const taskPages = useCompleteTimelinePages({
    hasNextPage: !!result.pageInfo?.hasNextPage,
    cursor: result.pageInfo?.endCursor,
    loading: result.loading,
    pageGeneration: result.pageGeneration,
    failed: !!result.error,
    fetchNext: () =>
      result.handleFetchMore({ direction: EnumCursorDirection.FORWARD }),
  });
  const tasks = useMemo(() => uniqueRecords(result.tasks), [result.tasks]);
  const tasksFinished =
    !result.loading && !taskPages.pending && !result.pageInfo?.hasNextPage;
  const taskError =
    result.error ||
    taskPages.error ||
    (tasksFinished && tasks.length !== result.totalCount);
  const lookupProjects =
    groupByProject && !projectId && tasksFinished && !taskError;
  const projectFilter = useMemo(() => {
    const ids = new Set<string>();
    if (lookupProjects) {
      for (const task of tasks) {
        if (task.projectId) ids.add(task.projectId);
      }
    }
    return { ...TIMELINE_PAGE, _ids: [...ids].sort() };
  }, [tasks, lookupProjects]);
  const needsProjectNames = projectFilter._ids.length > 0;
  const projectsQuery = useQuery(GET_PROJECTS_INLINE, {
    variables: { filter: projectFilter },
    skip: !needsProjectNames,
    notifyOnNetworkStatusChange: true,
  });
  const projectResult = projectsQuery.data?.getProjects;
  const projectPages = useCompleteTimelinePages({
    hasNextPage: needsProjectNames && !!projectResult?.pageInfo?.hasNextPage,
    cursor: projectResult?.pageInfo?.endCursor,
    loading: projectsQuery.loading,
    failed: !!projectsQuery.error,
    fetchNext: () =>
      projectsQuery.fetchMore({
        variables: {
          filter: {
            ...projectFilter,
            cursor: projectResult?.pageInfo?.endCursor,
          },
        },
        updateQuery: (prev, { fetchMoreResult }) =>
          !prev.getProjects || !fetchMoreResult.getProjects
            ? prev
            : {
                ...prev,
                getProjects: mergeCursorList(
                  EnumCursorDirection.FORWARD,
                  prev.getProjects,
                  fetchMoreResult.getProjects,
                ),
              },
      }),
  });
  const projects = useMemo(
    () => uniqueRecords(compactList(projectResult?.list)),
    [projectResult?.list],
  );
  const projectsFinished =
    !projectsQuery.loading &&
    !projectPages.pending &&
    !projectResult?.pageInfo?.hasNextPage;
  const projectError =
    needsProjectNames &&
    (projectsQuery.error ||
      projectPages.error ||
      (projectsFinished && projects.length !== projectResult?.totalCount));
  const error = taskError || projectError;
  return {
    tasks,
    projects,
    totalCount: result.totalCount,
    error,
    complete:
      !error && tasksFinished && (!needsProjectNames || projectsFinished),
    retry: () => {
      taskPages.retry();
      projectPages.retry();
      if (projectError) {
        void projectsQuery.refetch().catch(() => undefined);
      } else {
        void result.refetch().catch(() => undefined);
      }
    },
  };
};
