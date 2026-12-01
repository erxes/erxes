import {
  addDays,
  differenceInCalendarDays,
  isValid,
  parseISO,
  startOfDay,
} from 'date-fns';

export interface TimelineDates {
  startDate?: string | null;
  targetDate?: string | null;
}

export const parseScheduleDate = (value?: string | null): Date | undefined => {
  if (!value) return undefined;
  const date = parseISO(value);
  return isValid(date) ? date : undefined;
};

export const isScheduleOrdered = (start?: Date, end?: Date) =>
  !start || !end || start <= end;

const parseSchedule = ({ startDate, targetDate }: TimelineDates) => {
  const start = parseScheduleDate(startDate);
  const end = parseScheduleDate(targetDate);
  const invalid = Boolean(
    (startDate && !start) ||
      (targetDate && !end) ||
      !isScheduleOrdered(start, end),
  );
  return { start, end, invalid };
};

export const getTaskSchedule = (task: TimelineDates) => {
  const { start, end, invalid } = parseSchedule(task);
  const first = start ?? end;
  const last = end ?? start;
  if (invalid || !first || !last) return { range: null, invalid };

  return {
    range: {
      start: startOfDay(first),
      end: startOfDay(last),
      point: !start || !end,
      kind: start && end ? 'range' : start ? 'start' : 'due',
    },
    invalid,
  };
};

export type ScheduleChange = 'move' | 'start' | 'end';
export interface ScheduleDates {
  startDate: string | null;
  targetDate: string | null;
}

export const changedScheduleDates = (
  before: TimelineDates,
  after: TimelineDates,
): Partial<ScheduleDates> => {
  const changes: Partial<ScheduleDates> = {};
  for (const field of ['startDate', 'targetDate'] as const) {
    const previous = before[field] ?? null;
    const next = after[field] ?? null;
    if (previous === next) continue;
    if (previous && next && +parseISO(previous) === +parseISO(next)) continue;
    changes[field] = next;
  }
  return changes;
};

export const sameScheduleDates = (a: TimelineDates, b: TimelineDates) =>
  Object.keys(changedScheduleDates(a, b)).length === 0;

export const changeTaskSchedule = (
  task: TimelineDates,
  mode: ScheduleChange,
  days: number,
): ScheduleDates | null => {
  const { start, end, invalid } = parseSchedule(task);
  if (invalid || (!start && !end)) return null;

  let nextStart = start && mode !== 'end' ? addDays(start, days) : start;
  let nextEnd = end && mode !== 'start' ? addDays(end, days) : end;
  if (nextStart && nextEnd && nextStart > nextEnd) {
    if (mode === 'start') {
      nextStart = nextEnd;
    } else if (mode === 'move' && start && end) {
      // A DST transition can reverse local clock times after a calendar-day shift.
      const duration = end.getTime() - start.getTime();
      nextEnd = new Date(nextStart.getTime() + duration);
    } else {
      nextEnd = nextStart;
    }
  }
  return {
    startDate: nextStart?.toISOString() ?? null,
    targetDate: nextEnd?.toISOString() ?? null,
  };
};

export const getScheduleBounds = (
  ranges: Iterable<{ start: Date; end: Date } | null>,
) => {
  let bounds: { start: Date; end: Date } | null = null;
  for (const range of ranges) {
    if (!range) continue;
    if (!bounds) bounds = { start: range.start, end: range.end };
    if (range.start < bounds.start) bounds.start = range.start;
    if (range.end > bounds.end) bounds.end = range.end;
  }
  return bounds;
};

export const getTimelinePosition = (
  range: { start: Date; end: Date },
  windowStart: Date,
  dayCount: number,
) => {
  const start = differenceInCalendarDays(range.start, windowStart);
  const end = differenceInCalendarDays(range.end, windowStart);
  if (end < 0 || start >= dayCount) return null;

  return {
    offset: Math.max(0, start),
    days: Math.min(dayCount - 1, end) - Math.max(0, start) + 1,
    clippedStart: start < 0,
    clippedEnd: end >= dayCount,
  };
};
