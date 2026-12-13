import { getTaskSchedule, type TimelineDates } from './timelineDates';

interface GroupableTask extends TimelineDates {
  _id: string;
  name: string;
  projectId?: string | null;
}

export interface TimelineProject {
  _id: string;
  name: string;
}

export const groupTimelineTasks = <T extends GroupableTask>(
  tasks: T[],
  projects: TimelineProject[],
  order: 'start' | 'due' | 'name' = 'start',
) => {
  const sortKey = (task: T) =>
    order === 'name'
      ? 0
      : (getTaskSchedule(
          order === 'due' ? { targetDate: task.targetDate } : task,
        ).range?.start.getTime() ?? Infinity);
  const sorted = tasks
    .map((task) => ({ task, key: sortKey(task) }))
    .sort(
      (a, b) =>
        (a.key === b.key ? 0 : a.key - b.key) ||
        a.task.name.localeCompare(b.task.name) ||
        a.task._id.localeCompare(b.task._id),
    )
    .map((item) => item.task);
  const groups: (TimelineProject & { tasks: T[] })[] = projects.map(
    (project) => ({
      ...project,
      tasks: [],
    }),
  );
  const byId = new Map(groups.map((group) => [group._id, group]));
  const ungrouped: T[] = [];
  for (const task of sorted) {
    const groupId = task.projectId;
    const group = groupId ? byId.get(groupId) : undefined;
    if (group) group.tasks.push(task);
    else ungrouped.push(task);
  }
  return { groups, ungrouped, sorted };
};
