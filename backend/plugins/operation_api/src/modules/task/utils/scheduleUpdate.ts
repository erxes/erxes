import type { FilterQuery } from 'mongoose';
import type { ITaskDocument } from '../@types/task';

type TaskDates = {
  startDate?: Date | string | null;
  targetDate?: Date | string | null;
};

const parseDate = (value: TaskDates['startDate']) => {
  if (value == null) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime()))
    throw new Error('Task dates must be valid dates');
  return date;
};

export const taskScheduleUpdateFilter = (
  current: TaskDates,
  update: TaskDates,
): FilterQuery<ITaskDocument> => {
  const start = parseDate(update.startDate);
  const due = parseDate(update.targetDate);
  if (!start && !due) return {};

  const nextStart =
    update.startDate === undefined ? parseDate(current.startDate) : start;
  const nextDue =
    update.targetDate === undefined ? parseDate(current.targetDate) : due;
  if (nextStart && nextDue && nextStart > nextDue) {
    throw new Error('The task start date must be on or before its due date.');
  }

  if (start && update.targetDate === undefined) {
    return { $or: [{ targetDate: null }, { targetDate: { $gte: start } }] };
  }
  if (due && update.startDate === undefined) {
    return { $or: [{ startDate: null }, { startDate: { $lte: due } }] };
  }
  return {};
};
