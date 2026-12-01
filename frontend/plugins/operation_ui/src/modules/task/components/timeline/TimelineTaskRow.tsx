import { useRef, useState, type PointerEvent, type KeyboardEvent } from 'react';
import { differenceInCalendarDays, format, isSameDay } from 'date-fns';
import { IconCheck, IconFlag3Filled } from '@tabler/icons-react';
import { Button, cn, toast } from 'erxes-ui';
import { MembersInline } from 'ui-modules';
import { useTranslation } from 'react-i18next';
import { useGetStatusByTeam } from '@/task/hooks/useGetStatusByTeam';
import { STATUS_TYPES } from '@/operation/constants/statusConstants';
import { StatusInlineIcon } from '@/operation/components/StatusInline';
import {
  TimelineDateEditor,
  type TimelineDateEditorProps,
} from './TimelineDateEditor';
import {
  changeTaskSchedule,
  getTaskSchedule,
  getTimelinePosition,
  sameScheduleDates,
  type ScheduleChange,
  type TimelineDates,
} from './timelineDates';

export const TIMELINE_LABEL_WIDTH = 300;
export const TIMELINE_ROW_HEIGHT = 36;
const DRAG_THRESHOLD_PX = 4;
const MARKER_COLORS: Record<number, string> = {
  [STATUS_TYPES.UNSTARTED]: 'text-blue-600 dark:text-blue-400',
  [STATUS_TYPES.STARTED]: 'text-amber-700 dark:text-amber-400',
  [STATUS_TYPES.COMPLETED]: 'text-emerald-700 dark:text-emerald-400',
  [STATUS_TYPES.TRIAGE]: 'text-purple-600 dark:text-purple-400',
};

interface TimelineTaskRowProps extends TimelineDateEditorProps {
  start: Date;
  dayCount: number;
  dayWidth: number;
  canEdit: boolean;
  labelWidth?: number;
  visible?: { start: Date; end: Date };
  onOpen: (id: string) => void;
  onShowDate: (date: Date) => void;
}

export const TimelineTaskRow = ({
  task,
  start,
  dayCount,
  dayWidth,
  canEdit,
  labelWidth = TIMELINE_LABEL_WIDTH,
  visible,
  disabled,
  save,
  onOpen,
  onShowDate,
}: TimelineTaskRowProps) => {
  const { t } = useTranslation('operation');
  const { statuses } = useGetStatusByTeam({
    variables: { teamId: task.teamId },
  });
  const status = statuses.find((item) => item.value === task.status);
  const statusType = Number(status?.type);
  const completed = statusType === STATUS_TYPES.COMPLETED;
  const closed = completed || statusType === STATUS_TYPES.CANCELLED;
  const [preview, setPreview] = useState<TimelineDates | null>(null);
  const gesture = useRef<{
    x: number;
    mode: ScheduleChange;
    task: TimelineDates;
    days: number;
  } | null>(null);
  const suppressClick = useRef(false);
  const { range, invalid } = getTaskSchedule(preview ?? task);
  const position =
    range &&
    (getTimelinePosition(range, start, dayCount) ??
      (gesture.current
        ? {
            offset: range.end < start ? 0 : dayCount - 1,
            days: 1,
            clippedStart: range.end < start,
            clippedEnd: range.end >= start,
          }
        : null));
  const dateLabel = range
    ? range.kind === 'range'
      ? isSameDay(range.start, range.end)
        ? format(range.start, 'MMM d, yyyy')
        : `${format(range.start, 'MMM d')} – ${format(
            range.end,
            'MMM d, yyyy',
          )}`
      : `${range.kind === 'start' ? t('start-date') : t('due-date')}: ${format(
          range.start,
          'MMM d, yyyy',
        )}`
    : invalid
      ? t('timeline-invalid-dates', {
          defaultValue: 'Check start and due dates',
        })
      : t('timeline-unscheduled', { defaultValue: 'Unscheduled' });

  const begin = (
    event: PointerEvent<HTMLButtonElement>,
    mode: ScheduleChange,
  ) => {
    if (!canEdit || disabled || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = {
      x: event.clientX,
      mode,
      task: { startDate: task.startDate, targetDate: task.targetDate },
      days: 0,
    };
    suppressClick.current = false;
  };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const active = gesture.current;
    if (!active) return;
    const distance = event.clientX - active.x;
    if (!suppressClick.current && Math.abs(distance) <= DRAG_THRESHOLD_PX)
      return;
    suppressClick.current = true;
    const days = Math.round(distance / dayWidth);
    if (days === active.days) return;
    active.days = days;
    setPreview(changeTaskSchedule(active.task, active.mode, days));
  };
  const cancel = () => {
    gesture.current = null;
    setPreview(null);
  };
  const finish = () => {
    const active = gesture.current;
    cancel();
    if (!active?.days || !canEdit || disabled) return;
    if (!sameScheduleDates(active.task, task)) {
      toast({
        title: t('timeline-dates-changed', {
          defaultValue:
            'These dates changed while you were editing. Review the updated dates and apply your changes again.',
        }),
        variant: 'destructive',
      });
      return;
    }
    const dates = changeTaskSchedule(active.task, active.mode, active.days);
    if (dates) void save(task, dates);
  };
  const keyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    mode: ScheduleChange,
  ) => {
    // A resize handle may have received the click from the previous drag.
    if (!gesture.current) suppressClick.current = false;
    if (event.key === 'Escape') {
      cancel();
      return;
    }
    if (
      !canEdit ||
      disabled ||
      (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')
    )
      return;
    event.preventDefault();
    const dates = changeTaskSchedule(
      task,
      mode,
      (event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? 7 : 1),
    );
    if (dates) void save(task, dates);
  };
  const pointerHandlers = (mode: ScheduleChange) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) =>
      begin(event, mode),
    onPointerMove: move,
    onPointerUp: finish,
    onPointerCancel: cancel,
    onLostPointerCapture: cancel,
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) =>
      keyDown(event, mode),
  });
  const inView =
    !visible ||
    !range ||
    (range.start <= visible.end && range.end >= visible.start);
  const spanWidth = position ? position.days * dayWidth : 0;
  // Keep compressed ranges and point markers easy to grab. Center the hit
  // target on the scheduled interval, even when it is narrower than 24px.
  const barWidth = range?.point ? 24 : Math.max(24, spanWidth - 4);
  const barLeft = position
    ? position.offset * dayWidth + (spanWidth - barWidth) / 2
    : 0;
  const visibleLeft = visible
    ? differenceInCalendarDays(visible.start, start) * dayWidth
    : 0;
  const visibleRight = visible
    ? (differenceInCalendarDays(visible.end, start) + 1) * dayWidth
    : dayCount * dayWidth;
  const spaceBefore = Math.max(0, barLeft - visibleLeft - 6);
  const spaceAfter = Math.max(0, visibleRight - barLeft - barWidth - 6);
  const outsideLabel = Math.max(spaceBefore, spaceAfter) >= 48 || barWidth < 60;
  const insideLeft = Math.max(20, visibleLeft - barLeft + 4);
  const labelBefore = spaceAfter < 120 && spaceBefore > spaceAfter;

  return (
    <div className="group/timeline-row flex h-9 border-b border-border/40 hover:bg-muted/20">
      <div
        className="sticky left-0 z-10 flex shrink-0 items-center gap-1 border-r bg-background px-2"
        style={{ width: labelWidth }}
      >
        <Button
          variant="ghost"
          className={cn(
            'h-8 min-w-0 flex-1 justify-start gap-2 px-1 text-xs font-normal',
            closed && 'text-muted-foreground',
          )}
          onClick={() => onOpen(task._id)}
          title={task.name}
        >
          <StatusInlineIcon statusType={status?.type} />
          <span className="truncate">{task.name}</span>
        </Button>
        {task.assigneeId && (
          <MembersInline.Provider memberIds={[task.assigneeId]}>
            <MembersInline.Avatar className="size-5" />
          </MembersInline.Provider>
        )}
        {canEdit && (
          <div className="opacity-0 transition-opacity group-hover/timeline-row:opacity-100 focus-within:opacity-100">
            <TimelineDateEditor task={task} disabled={disabled} save={save} />
          </div>
        )}
      </div>
      <div className="relative shrink-0" style={{ width: dayCount * dayWidth }}>
        {range && position && (inView || gesture.current) ? (
          <div
            className="absolute top-1.5 h-6"
            style={{
              left: barLeft,
              width: barWidth,
            }}
          >
            <Button
              variant="ghost"
              size="sm"
              disabled={disabled}
              className={cn(
                'group/marker relative h-6 w-full rounded-full bg-transparent p-0 text-xs font-normal shadow-none hover:bg-transparent',
                outsideLabel ? 'overflow-visible' : 'overflow-hidden',
                MARKER_COLORS[statusType] ?? 'text-muted-foreground',
                canEdit && 'touch-none cursor-grab active:cursor-grabbing',
              )}
              title={`${task.name}\n${status?.label ?? ''}\n${dateLabel}`}
              aria-label={[task.name, status?.label, dateLabel]
                .filter(Boolean)
                .join(', ')}
              aria-describedby={
                canEdit ? 'operation-timeline-edit-help' : undefined
              }
              {...pointerHandlers('move')}
              onClick={() => {
                if (suppressClick.current) {
                  suppressClick.current = false;
                  return;
                }
                onOpen(task._id);
              }}
            >
              {range.kind === 'due' ? (
                <span
                  aria-hidden
                  className="size-2.5 rounded-full bg-current ring-2 ring-background"
                />
              ) : range.kind === 'start' ? (
                <IconFlag3Filled aria-hidden className="size-3.5" />
              ) : (
                <span
                  aria-hidden
                  className={cn(
                    'pointer-events-none flex h-4 w-full items-center rounded-full bg-current/15 px-1 ring-1 ring-current/25 ring-inset group-hover/marker:bg-current/25 group-focus-visible/marker:bg-current/25',
                    barWidth < 40 && 'justify-center',
                    position.clippedStart && 'rounded-l-none',
                    position.clippedEnd && 'rounded-r-none',
                  )}
                >
                  {completed ? (
                    <IconCheck className="size-3 shrink-0" stroke={3} />
                  ) : (
                    <StatusInlineIcon
                      statusType={status?.type}
                      className="size-3 text-current"
                    />
                  )}
                </span>
              )}
              <span
                className={cn(
                  'absolute top-0 h-6 truncate text-left leading-6',
                  outsideLabel && 'rounded-sm bg-background px-0.5',
                  closed ? 'text-muted-foreground' : 'text-foreground',
                )}
                style={
                  outsideLabel
                    ? {
                        [labelBefore ? 'right' : 'left']: barWidth + 6,
                        maxWidth: labelBefore ? spaceBefore : spaceAfter,
                      }
                    : {
                        left: insideLeft,
                        maxWidth: Math.max(
                          0,
                          Math.min(barWidth, visibleRight - barLeft) -
                            insideLeft -
                            4,
                        ),
                      }
                }
              >
                {task.name}
              </span>
            </Button>
            {canEdit &&
              !range.point &&
              (['start', 'end'] as const)
                .filter(
                  (mode) =>
                    gesture.current?.mode === mode ||
                    !(mode === 'start'
                      ? position.clippedStart
                      : position.clippedEnd),
                )
                .map((mode) => (
                  <Button
                    key={mode}
                    variant="ghost"
                    size="icon"
                    disabled={disabled}
                    className={cn(
                      'absolute top-0 h-6 w-2 touch-none cursor-ew-resize rounded-sm px-0 hover:bg-transparent hover:before:absolute hover:before:h-2 hover:before:w-0.5 hover:before:rounded-full hover:before:bg-foreground/50',
                      mode === 'start' ? 'left-0' : 'right-0',
                    )}
                    aria-label={t(
                      mode === 'start'
                        ? 'timeline-resize-start'
                        : 'timeline-resize-end',
                      {
                        defaultValue:
                          mode === 'start'
                            ? 'Adjust start date for {{name}}'
                            : 'Adjust due date for {{name}}',
                        name: task.name,
                      },
                    )}
                    {...pointerHandlers(mode)}
                  />
                ))}
          </div>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="sticky top-1.5 ml-2 mt-1.5 h-6 bg-background text-xs font-normal text-muted-foreground"
            style={{ left: labelWidth }}
            title={
              range
                ? t('timeline-jump-date', {
                    defaultValue: 'Go to {{date}}',
                    date: dateLabel,
                  })
                : undefined
            }
            onClick={() => (range ? onShowDate(range.start) : onOpen(task._id))}
          >
            {range ? `${dateLabel} ↗` : dateLabel}
          </Button>
        )}
      </div>
    </div>
  );
};
