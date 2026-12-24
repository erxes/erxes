import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ITask } from '@/task/types';
import { getTaskSchedule, getScheduleBounds } from './timelineDates';
import { groupTimelineTasks, type TimelineProject } from './timelineGroups';
import type { TimelineGrouping, TimelineOrder } from './TimelineToolbar';
import type { TimelinePeriod } from './useTimelineWindow';

export type TimelineEntry =
  | { kind: 'empty'; id: 'empty' }
  | { kind: 'task'; id: string; task: ITask }
  | {
      kind: 'group';
      id: string;
      name: string;
      count: number;
      project: boolean;
      expanded: boolean;
    };

interface TimelineRowsOptions {
  tasks: ITask[];
  projects: TimelineProject[];
  grouping: TimelineGrouping;
  order: TimelineOrder;
  search: string;
  nameFilter?: string | null;
  settled: TimelinePeriod;
  complete: boolean;
}

interface TimelineRows {
  entries: TimelineEntry[];
  scheduledCount: number;
  unscheduledCount: number;
  bounds: TimelinePeriod | null;
  searching: boolean;
  hasLocalSearch: boolean;
  toggleGroup: (id: string) => void;
}

export const useTimelineRows = ({
  tasks,
  projects,
  grouping,
  order,
  search,
  nameFilter,
  settled,
  complete,
}: TimelineRowsOptions): TimelineRows => {
  const { t } = useTranslation('operation');
  const searchTerm = useDeferredValue(search.trim().toLocaleLowerCase());
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () => new Set(['unscheduled']),
  );
  const matchingTasks = useMemo(
    () =>
      tasks.filter(
        (task) =>
          !searchTerm || task.name.toLocaleLowerCase().includes(searchTerm),
      ),
    [tasks, searchTerm],
  );
  const searching = Boolean(searchTerm || nameFilter?.trim());
  const schedules = useMemo(
    () =>
      new Map(
        matchingTasks.map((task) => [task._id, getTaskSchedule(task).range]),
      ),
    [matchingTasks],
  );
  const bounds = useMemo(
    () => getScheduleBounds(schedules.values()),
    [schedules],
  );
  const projectGroups = useMemo(() => {
    const known = new Map(projects.map((project) => [project._id, project]));
    for (const task of matchingTasks)
      if (task.projectId && !known.has(task.projectId))
        known.set(task.projectId, {
          _id: task.projectId,
          name: t('timeline-unavailable-project', {
            defaultValue: 'Project unavailable',
          }),
        });
    return groupTimelineTasks(
      matchingTasks,
      [...known.values()].sort((a, b) => a.name.localeCompare(b.name)),
      order,
    );
  }, [matchingTasks, projects, order, t]);

  const visibleRows = useMemo(() => {
    const scheduledInView = (task: ITask) => {
      const range = schedules.get(task._id);
      return (
        range &&
        (searching ||
          (range.start <= settled.end && range.end >= settled.start))
      );
    };
    const unscheduled = projectGroups.sorted.filter(
      (task) => !schedules.get(task._id),
    );
    let scheduledCount = 0;
    const rows: TimelineEntry[] = [];
    const appendTasks = (items: ITask[]) =>
      items.forEach((task) =>
        rows.push({ kind: 'task', id: `task:${task._id}`, task }),
      );
    const appendGroup = (
      id: string,
      name: string,
      items: ITask[],
      isProject: boolean,
    ) => {
      if (!items.length) return;
      const expanded = !collapsed.has(id);
      rows.push({
        kind: 'group',
        id,
        name,
        count: items.length,
        project: isProject,
        expanded,
      });
      if (expanded) appendTasks(items);
    };
    if (grouping === 'project') {
      const addProject = (
        id: string,
        name: string,
        tasks: ITask[],
        isProject: boolean,
      ) => {
        const items = tasks.filter(scheduledInView);
        scheduledCount += items.length;
        appendGroup(id, name, items, isProject);
      };
      for (const group of projectGroups.groups)
        addProject(`project:${group._id}`, group.name, group.tasks, true);
      addProject(
        'no-project',
        t('timeline-no-project', { defaultValue: 'No project' }),
        projectGroups.ungrouped,
        false,
      );
    } else {
      const items = projectGroups.sorted.filter(scheduledInView);
      scheduledCount = items.length;
      appendTasks(items);
    }
    if (!scheduledCount && complete && (!searching || !unscheduled.length))
      rows.push({ kind: 'empty', id: 'empty' });
    appendGroup(
      'unscheduled',
      t('timeline-unscheduled', { defaultValue: 'Unscheduled' }),
      unscheduled,
      false,
    );
    return {
      entries: rows,
      scheduledCount,
      unscheduledCount: unscheduled.length,
    };
  }, [
    projectGroups,
    schedules,
    settled,
    searching,
    complete,
    grouping,
    collapsed,
    t,
  ]);

  const toggleGroup = (id: string) =>
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return {
    ...visibleRows,
    bounds,
    searching,
    hasLocalSearch: Boolean(searchTerm),
    toggleGroup,
  };
};
