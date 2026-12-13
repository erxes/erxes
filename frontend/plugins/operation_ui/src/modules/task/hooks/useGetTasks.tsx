import { getTaskDateFilterVariables } from '@/task/utils/dateFilters';
import { GET_TASKS } from '@/task/graphql/queries/getTasks';
import { TASK_LIST_CHANGED } from '@/task/graphql/subscriptions/taskListChanged';
import {
  compactList,
  mergeCursorList,
  toCursorPageInfo,
} from '@/operation/utils/cursorList';
import {
  NetworkStatus,
  QueryHookOptions,
  useQuery,
  useSubscription,
} from '@apollo/client';
import {
  EnumCursorDirection,
  isUndefinedOrNull,
  useNonNullMultiQueryState,
  useToast,
  validateFetchMore,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useAtomValue } from 'jotai';
import { useEffect, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { useDebouncedCallback } from 'use-debounce';
import { currentUserState } from 'ui-modules';
import type {
  CycleFilterType,
  GetTasksQuery,
  GetTasksQueryVariables,
  ITaskFilter,
} from '~/gql/graphql';
import { reconcileTaskListChanges } from './reconcileTaskListChanges';

const TASKS_PER_PAGE = 30;

export const useTasksVariables = (variables?: ITaskFilter): ITaskFilter => {
  const { teamId } = useParams();
  const {
    searchValue,
    assignee,
    team,
    priority,
    status,
    milestone,
    tags,
    cycleFilter,
    createdBy,
    estimatePoint,
    targetDateStartDate,
    createdStartDate,
    updatedStartDate,
    startDateStartDate,
    completedStartDate,
    project,
    projectStatus,
    projectPriority,
    projectLeadId,
    projectMilestoneName,
    customerId,
    companyId,
  } = useNonNullMultiQueryState<{
    searchValue: string;
    assignee: string;
    createdBy: string;
    team: string;
    priority: number;
    status: string | number;
    milestone: string;
    tags: string[];
    cycleFilter: CycleFilterType;
    estimatePoint: number;
    targetDateStartDate: string;
    createdStartDate: string;
    updatedStartDate: string;
    startDateStartDate: string;
    completedStartDate: string;
    project: string;
    projectStatus: number;
    projectPriority: number;
    projectLeadId: string;
    projectMilestoneName: string;
    customerId: string;
    companyId: string;
  }>([
    'searchValue',
    'assignee',
    'team',
    'priority',
    'status',
    'milestone',
    'tags',
    'cycleFilter',
    'createdBy',
    'estimatePoint',
    'targetDateStartDate',
    'createdStartDate',
    'updatedStartDate',
    'startDateStartDate',
    'completedStartDate',
    'project',
    'projectStatus',
    'projectPriority',
    'projectLeadId',
    'projectMilestoneName',
    'customerId',
    'companyId',
  ]);
  const currentUser = useAtomValue(currentUserState);

  return {
    cursor: '',
    limit: TASKS_PER_PAGE,
    direction: 'forward',
    name: searchValue,
    assigneeId: assignee,
    teamId: teamId || team,
    priority: priority,
    status: teamId && typeof status === 'string' ? status : undefined,
    statusType: !teamId && typeof status === 'number' ? status : undefined,
    milestoneId: milestone,
    tagIds: tags,
    cycleFilter: cycleFilter,
    estimatePoint: estimatePoint,
    ...getTaskDateFilterVariables({
      targetDateStartDate,
      createdStartDate,
      updatedStartDate,
      startDateStartDate,
      completedStartDate,
    }),
    projectId: project,
    projectStatus: projectStatus,
    projectPriority: projectPriority,
    projectLeadId: projectLeadId,
    projectMilestoneName: projectMilestoneName,
    customerId,
    companyId,
    ...variables,
    createdBy: createdBy ?? variables?.createdBy,
    ...(!variables?.teamId &&
      !variables?.userId &&
      !variables?.createdBy &&
      !assignee &&
      currentUser?._id && {
        userId: currentUser._id,
      }),
  };
};

export const useTasks = (
  options?: QueryHookOptions<GetTasksQuery, GetTasksQueryVariables> & {
    variables?: ITaskFilter;
    completeIdOrderedList?: boolean;
  },
) => {
  const { t } = useTranslation('operation');
  const { completeIdOrderedList, ...queryOptions } = options ?? {};
  const rawVariables = useTasksVariables(queryOptions.variables);

  const variables = useMemo(
    () => rawVariables,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(rawVariables)],
  );
  const { toast } = useToast();
  const skip = queryOptions.skip || isUndefinedOrNull(variables.cursor);
  const live = useMemo(
    () => ({
      query: { query: GET_TASKS, variables: { filter: variables } },
      active: !skip,
      refreshing: false,
      changedIds: new Set<string | null>(),
      pageGeneration: 0,
    }),
    [variables, skip],
  );
  const { client, data, loading, error, fetchMore, refetch, observable } =
    useQuery(GET_TASKS, {
      ...queryOptions,
      variables: live.query.variables,
      skip,
      notifyOnNetworkStatusChange: true,
      fetchPolicy: 'cache-and-network',
      onError: (e) => {
        toast({
          title: t('error'),
          description: e.message,
          variant: 'destructive',
        });
      },
    });

  const tasks = data?.getTasks?.list
    ? compactList(data.getTasks.list)
    : undefined;
  const pageInfo = toCursorPageInfo(data?.getTasks?.pageInfo);
  const totalCount = data?.getTasks?.totalCount;

  const refreshChanges = useDebouncedCallback(
    async () => {
      if (live.refreshing) return;
      live.refreshing = true;
      try {
        while (
          live.active &&
          live.changedIds.size &&
          !observable.getCurrentResult().loading
        ) {
          const ids = [...live.changedIds];
          live.changedIds.clear();
          const reconciled =
            completeIdOrderedList &&
            (await reconcileTaskListChanges(
              client,
              live.query,
              ids,
              () => live.active,
            ).catch(() => false));
          if (!reconciled && live.active)
            await refetch().catch(() => undefined);
        }
      } finally {
        live.refreshing = false;
      }
    },
    1000,
    { maxWait: 2000 },
  );

  useEffect(() => {
    live.active = !skip;
    // Refetches may also come from a mutation elsewhere in the plugin. A page
    // requested before the refresh must never merge into its replacement.
    const watch = observable.subscribe({
      next: (result) => {
        if (result.networkStatus === NetworkStatus.refetch) {
          live.pageGeneration++;
        }
        // A notification arriving during an older request needs its own fresh response; Apollo would deduplicate two simultaneous identical queries.
        if (!result.loading && live.changedIds.size) void refreshChanges();
      },
      error: () => undefined,
    });
    return () => {
      live.active = false;
      refreshChanges.cancel();
      watch.unsubscribe();
    };
  }, [live, observable, refreshChanges, skip]);

  useSubscription(TASK_LIST_CHANGED, {
    variables: live.query.variables,
    skip,
    fetchPolicy: 'no-cache',
    ignoreResults: true,
    onData: ({ data: subData }) => {
      const event = subData.data?.operationTaskListChanged;
      if (!event) return;
      if (event.type === 'delete' && event.task?._id) {
        const id = client.cache.identify(event.task);
        if (id && client.cache.evict({ id })) client.cache.gc();
      }
      live.changedIds.add(event.task?._id ?? null);
      void refreshChanges();
    },
  });

  const handleFetchMore = ({
    direction,
  }: {
    direction: EnumCursorDirection;
  }) => {
    if (
      observable.getCurrentResult().loading ||
      !validateFetchMore({ direction, pageInfo })
    ) {
      return;
    }

    const generation = live.pageGeneration;
    const edge =
      direction === EnumCursorDirection.FORWARD ? 'endCursor' : 'startCursor';
    const cursor = pageInfo?.[edge];
    return fetchMore({
      variables: {
        filter: {
          ...variables,
          cursor,
          limit: variables.limit ?? TASKS_PER_PAGE,
          direction:
            direction === EnumCursorDirection.FORWARD ? 'forward' : 'backward',
        },
      },
      updateQuery: (prev, { fetchMoreResult }) => {
        if (
          !live.active ||
          generation !== live.pageGeneration ||
          !fetchMoreResult.getTasks ||
          !prev.getTasks ||
          prev.getTasks.pageInfo?.[edge] !== cursor
        )
          return prev;

        return {
          ...prev,
          getTasks: mergeCursorList(
            direction,
            prev.getTasks,
            fetchMoreResult.getTasks,
          ),
        };
      },
    }).catch((error: unknown) => {
      if (live.active && generation === live.pageGeneration) throw error;
    });
  };

  return {
    loading,
    pageGeneration: live.pageGeneration,
    error,
    refetch,
    tasks,
    handleFetchMore,
    pageInfo,
    totalCount,
  };
};
