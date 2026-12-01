import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { useAtomValue, useSetAtom } from 'jotai';
import { format } from 'date-fns';
import { Button, Spinner } from 'erxes-ui';
import { currentUserState, usePermissionCheck } from 'ui-modules';
import { useTasksVariables } from '@/task/hooks/useGetTasks';
import { useCreateTaskRecord } from '@/task/hooks/useCreateTaskRecord';
import { useGetProject } from '@/project/hooks/useGetProject';
import { taskTotalCountAtom } from '@/task/states/tasksTotalCountState';
import type { ITaskFilter } from '~/gql/graphql';
import { getTaskSchedule } from './timelineDates';
import { getTimelineTaskDraft } from './timelineDraft';
import { TimelineEmptyState } from './TimelineEmptyState';
import { TimelineGrid } from './TimelineGrid';
import { TIMELINE_LABEL_WIDTH } from './TimelineTaskRow';
import {
  TimelineToolbar,
  type TimelineGrouping,
  type TimelineOrder,
} from './TimelineToolbar';
import { useTimelineData } from './useTimelineData';
import { useTimelineRows } from './useTimelineRows';
import { useTimelineWindow } from './useTimelineWindow';
import { fitTimelineWindow } from './timelineWindow';

const ProjectTasksTimeline = ({
  filter,
  projectId,
}: {
  filter: ITaskFilter;
  projectId?: string;
}) => {
  const { t } = useTranslation('operation');
  const [grouping, setGrouping] = useState<TimelineGrouping>(
    projectId ? 'none' : 'project',
  );
  const {
    tasks,
    projects,
    totalCount,
    complete: tasksComplete,
    error: tasksError,
    retry: retryTasks,
  } = useTimelineData(filter, projectId, grouping === 'project');
  const {
    project,
    loading: projectLoading,
    error: projectError,
    refetch: refetchProject,
  } = useGetProject(projectId);
  const complete = tasksComplete && !projectLoading && !projectError;
  const error = tasksError || projectError;
  const retry = () => {
    retryTasks();
    if (projectId) void refetchProject().catch(() => undefined);
  };
  const setTotalCount = useSetAtom(taskTotalCountAtom);
  const { openTaskDraft } = useCreateTaskRecord();
  const { hasActionPermission } = usePermissionCheck();
  const canEdit = hasActionPermission('taskUpdate');
  const canCreate =
    hasActionPermission('taskCreate') &&
    (!projectId || !!project?.teamIds?.length);
  const viewport = useRef<HTMLDivElement>(null);
  const [viewportWidth, setViewportWidth] = useState(1000);
  const labelWidth = Math.min(
    TIMELINE_LABEL_WIDTH,
    Math.round(viewportWidth * 0.4),
  );
  const [order, setOrder] = useState<TimelineOrder>('start');
  const [search, setSearch] = useState('');
  useEffect(() => {
    setTotalCount(typeof totalCount === 'number' ? totalCount : null);
  }, [totalCount, setTotalCount]);
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setViewportWidth(element.clientWidth),
    );
    observer.observe(element);
    setViewportWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);
  const calendar = useTimelineWindow(
    viewport,
    Math.max(1, viewportWidth - labelWidth),
  );
  const {
    entries,
    scheduledCount,
    unscheduledCount,
    bounds,
    searching,
    hasLocalSearch,
    toggleGroup,
  } = useTimelineRows({
    tasks,
    projects,
    grouping,
    order,
    search,
    nameFilter: filter.name,
    settled: calendar.settled,
    complete,
  });
  const projectDue = getTaskSchedule({ targetDate: project?.targetDate }).range;
  const zoomToTasks = () => calendar.navigate(fitTimelineWindow(bounds));
  const canZoomToTasks = Boolean(complete && bounds);
  const showToday = () => calendar.showDate(new Date());
  const createTask = (date: Date) =>
    openTaskDraft(
      getTimelineTaskDraft(date, {
        teamId: filter.teamId,
        projectId,
        projectTeamIds: project?.teamIds,
      }),
    );

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      aria-label={t('timeline', { defaultValue: 'Timeline' })}
    >
      <TimelineToolbar
        search={search}
        onSearch={setSearch}
        grouping={grouping}
        onGrouping={setGrouping}
        order={order}
        onOrder={setOrder}
        scale={calendar.window.scale}
        projectId={projectId}
        period={calendar.period}
        onMonth={calendar.onMonth}
        onScale={calendar.onScale}
        canFit={canZoomToTasks}
        onFit={zoomToTasks}
        onToday={showToday}
        onPrevious={() => calendar.step(-1)}
        onNext={() => calendar.step(1)}
      />
      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b p-3 text-sm text-destructive"
        >
          <span>
            {t('timeline-load-error', {
              defaultValue:
                'Could not load the complete schedule. Displayed tasks may be incomplete.',
            })}
          </span>
          <Button variant="outline" size="sm" onClick={retry}>
            {t('timeline-retry', { defaultValue: 'Retry' })}
          </Button>
        </div>
      )}
      <TimelineGrid
        viewport={viewport}
        labelWidth={labelWidth}
        calendar={calendar}
        entries={entries}
        projectDue={projectDue}
        canEdit={canEdit}
        canCreate={canCreate}
        onCreate={createTask}
        onToggleGroup={toggleGroup}
        emptyState={
          <TimelineEmptyState
            width={viewportWidth}
            period={calendar.settled}
            searching={searching}
            onClearSearch={hasLocalSearch ? () => setSearch('') : undefined}
            onZoom={canZoomToTasks ? zoomToTasks : undefined}
            onToday={showToday}
          />
        }
      />
      <div
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-3 py-1.5 text-[11px] text-muted-foreground"
        role="status"
        aria-live="polite"
      >
        <span>
          {scheduledCount}{' '}
          {searching
            ? t('timeline-scheduled-matches', {
                defaultValue: 'scheduled matches',
              })
            : t('timeline-scheduled-in-view', {
                defaultValue: 'scheduled in view',
              })}{' '}
          · {unscheduledCount}{' '}
          {t('timeline-unscheduled', { defaultValue: 'Unscheduled' })}
          {projectDue &&
            ` · ${t('timeline-project-due', {
              defaultValue: 'Project due {{date}}',
              date: format(projectDue.start, 'MMM d, yyyy'),
            })}`}
        </span>
        {!complete && (
          <span className="flex items-center gap-2">
            {!error && <Spinner className="size-3" />}
            {tasks.length} / {totalCount ?? '…'} {t('tasks')}
          </span>
        )}
      </div>
      <p id="operation-timeline-edit-help" className="sr-only">
        {t('timeline-edit-help', {
          defaultValue:
            'Drag to move dates; drag an edge to resize. Focus a bar or edge and use ← / → (Shift: 7 days). Use the calendar button to set or clear dates.',
        })}
      </p>
    </div>
  );
};

export const TasksTimeline = ({
  isCreatedView = false,
}: {
  isCreatedView?: boolean;
}) => {
  const { projectId, cycleId } = useParams();
  const currentUser = useAtomValue(currentUserState);
  const filter = useTasksVariables({
    ...(projectId && { projectId }),
    ...(cycleId && { cycleId }),
    ...(isCreatedView
      ? { createdBy: currentUser?._id }
      : { userId: currentUser?._id }),
  });
  const selectedProjectId =
    filter.projectId && filter.projectId !== 'no-project'
      ? filter.projectId
      : undefined;
  if (!currentUser?._id)
    return (
      <div className="flex flex-1 items-center justify-center">
        <Spinner />
      </div>
    );
  return (
    <ProjectTasksTimeline
      key={JSON.stringify(filter)}
      filter={filter}
      projectId={selectedProjectId}
    />
  );
};
