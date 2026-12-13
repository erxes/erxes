import {
  addDays,
  differenceInCalendarDays,
  eachDayOfInterval,
  eachMonthOfInterval,
  eachWeekOfInterval,
  startOfDay,
} from 'date-fns';

export type TimelineScale = 'days' | 'weeks' | 'months' | 'fit';
export interface TimelineWindow {
  start: Date;
  dayCount: number;
  scale: TimelineScale;
}

export const fitTimelineWindow = (
  bounds: { start: Date; end: Date } | null,
): TimelineWindow => {
  const start = bounds ? addDays(bounds.start, -3) : startOfDay(new Date());
  return {
    start,
    dayCount: bounds
      ? Math.max(14, differenceInCalendarDays(bounds.end, start) + 4)
      : 42,
    scale: 'fit',
  };
};

export const getTimelineTicks = (
  { start, dayCount, scale }: TimelineWindow,
  dayWidth?: number,
) => {
  const end = addDays(start, dayCount - 1);
  let resolution =
    scale === 'fit'
      ? dayCount <= 70
        ? 'days'
        : dayCount <= 370
          ? 'weeks'
          : 'months'
      : scale === 'months'
        ? 'weeks'
        : 'days';
  if (scale === 'fit' && dayWidth !== undefined) {
    resolution =
      dayWidth >= 24 ? 'days' : dayWidth * 7 >= 40 ? 'weeks' : 'months';
  }
  if (scale === 'weeks' && dayWidth !== undefined && dayWidth < 16)
    resolution = 'weeks';
  const interval = { start, end };
  const dates =
    dayCount > 365 * 50
      ? Array.from({ length: 100 }, (_, index) =>
          addDays(start, index * Math.ceil(dayCount / 100)),
        ).filter((date) => date <= end)
      : resolution === 'days'
        ? eachDayOfInterval(interval)
        : resolution === 'weeks'
          ? eachWeekOfInterval(interval, { weekStartsOn: 1 })
          : eachMonthOfInterval(interval);
  const boundaries = [start, ...dates.filter((date) => date > start)];
  return boundaries.map((date, index) => ({
    date,
    offset: differenceInCalendarDays(date, start),
    days: differenceInCalendarDays(
      boundaries[index + 1] ?? addDays(end, 1),
      date,
    ),
  }));
};

export const getTimelineMonths = ({ start, dayCount }: TimelineWindow) => {
  const end = addDays(start, dayCount - 1);
  const boundaries = [
    start,
    ...eachMonthOfInterval({ start, end }).filter((date) => date > start),
  ];
  return boundaries.map((date, index) => ({
    date,
    offset: differenceInCalendarDays(date, start),
    days: differenceInCalendarDays(
      boundaries[index + 1] ?? addDays(end, 1),
      date,
    ),
  }));
};
