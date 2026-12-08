import { useMemo, type ReactNode, type RefObject } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { differenceInCalendarDays, isWeekend } from 'date-fns';
import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { Button, cn, ScrollArea } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useTaskDetailSheet } from '@/task/hooks/useTaskDetailSheet';
import {
  TimelineCalendarHeader,
  TIMELINE_HEADER_HEIGHT,
} from './TimelineCalendarHeader';
import { TimelineTaskRow, TIMELINE_ROW_HEIGHT } from './TimelineTaskRow';
import { getTimelinePosition } from './timelineDates';
import { getTimelineTicks } from './timelineWindow';
import type { TimelineEntry } from './useTimelineRows';
import { useTimelineSchedule } from './useTimelineSchedule';
import type { TimelinePeriod, useTimelineWindow } from './useTimelineWindow';

interface TimelineGridProps {
  viewport: RefObject<HTMLDivElement>;
  calendar: ReturnType<typeof useTimelineWindow>;
  labelWidth: number;
  entries: TimelineEntry[];
  projectDue: TimelinePeriod | null;
  canEdit: boolean;
  canCreate: boolean;
  onCreate: (date: Date) => void;
  onToggleGroup: (id: string) => void;
  emptyState: ReactNode;
}

export const TimelineGrid = ({
  viewport,
  calendar,
  labelWidth,
  entries,
  projectDue,
  canEdit,
  canCreate,
  onCreate,
  onToggleGroup,
  emptyState,
}: TimelineGridProps) => {
  const { t } = useTranslation('operation');
  const { window, dayWidth, period } = calendar;
  const [, openTask] = useTaskDetailSheet();
  const { save, pending } = useTimelineSchedule();
  const chartWidth = window.dayCount * dayWidth;
  const todayOffset = differenceInCalendarDays(new Date(), window.start);
  const projectDuePosition =
    projectDue &&
    getTimelinePosition(projectDue, window.start, window.dayCount);
  const ticks = useMemo(
    () => getTimelineTicks(window, dayWidth),
    [window, dayWidth],
  );
  const virtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => viewport.current,
    estimateSize: (index) =>
      entries[index].kind === 'empty' ? 76 : TIMELINE_ROW_HEIGHT,
    overscan: 8,
    scrollMargin: TIMELINE_HEADER_HEIGHT,
    getItemKey: (index) => entries[index].id,
  });

  return (
    <ScrollArea.Root type="always" className="min-h-0 flex-1">
      <ScrollArea.Viewport
        ref={viewport}
        tabIndex={0}
        role="region"
        aria-label={t('timeline-calendar', {
          defaultValue: 'Task schedule calendar',
        })}
        className="h-full w-full [overflow-anchor:none] [&>div]:h-full"
        onScroll={calendar.onScroll}
        onKeyDown={(event) => {
          if (
            event.target !== event.currentTarget ||
            (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')
          )
            return;
          event.preventDefault();
          const direction = event.key === 'ArrowLeft' ? -1 : 1;
          const days = Math.max(
            event.shiftKey ? 7 : 1,
            Math.ceil(1 / dayWidth),
          );
          event.currentTarget.scrollLeft =
            (Math.round(event.currentTarget.scrollLeft / dayWidth) +
              direction * days) *
            dayWidth;
        }}
      >
        <div
          className="flex flex-col pb-3"
          style={{ width: labelWidth + chartWidth, minHeight: '100%' }}
        >
          <TimelineCalendarHeader
            visible={period}
            window={window}
            dayWidth={dayWidth}
            labelWidth={labelWidth}
            canCreate={canCreate}
            onCreate={onCreate}
          />
          <div
            className="relative flex-1"
            style={{ minHeight: virtualizer.getTotalSize() }}
          >
            {ticks.map((tick) => (
              <div
                key={tick.offset}
                aria-hidden
                className={cn(
                  'pointer-events-none absolute inset-y-0 border-l border-border/40',
                  tick.days === 1 && isWeekend(tick.date) && 'bg-muted/20',
                )}
                style={{
                  left: labelWidth + tick.offset * dayWidth,
                  width: tick.days * dayWidth,
                }}
              />
            ))}
            {todayOffset >= 0 && todayOffset < window.dayCount && (
              <div
                aria-hidden
                className="pointer-events-none absolute inset-y-0 bg-primary/[0.07]"
                style={{
                  left: labelWidth + todayOffset * dayWidth,
                  width: dayWidth,
                }}
              />
            )}
            {projectDuePosition && (
              <div
                aria-hidden
                className="pointer-events-none absolute inset-y-0 border-l border-dashed border-destructive/70"
                style={{
                  left:
                    labelWidth + (projectDuePosition.offset + 0.5) * dayWidth,
                }}
              />
            )}
            <div aria-hidden className="pointer-events-none absolute inset-0">
              <div
                className="sticky left-0 h-full border-r bg-background"
                style={{ width: labelWidth }}
              />
            </div>
            {virtualizer.getVirtualItems().map((item) => {
              const entry = entries[item.index];
              return (
                <div
                  key={item.key}
                  className="absolute left-0 top-0 w-full"
                  style={{
                    height: item.size,
                    transform: `translateY(${
                      item.start - TIMELINE_HEADER_HEIGHT
                    }px)`,
                  }}
                >
                  {entry.kind === 'task' ? (
                    <TimelineTaskRow
                      task={entry.task}
                      labelWidth={labelWidth}
                      start={window.start}
                      dayCount={window.dayCount}
                      dayWidth={dayWidth}
                      canEdit={canEdit}
                      disabled={pending.has(entry.task._id)}
                      save={save}
                      onOpen={openTask}
                      visible={period}
                      onShowDate={calendar.showDate}
                    />
                  ) : entry.kind === 'empty' ? (
                    emptyState
                  ) : (
                    <div className="flex h-9 border-b border-border/50 bg-muted/10">
                      <div
                        className="sticky left-0 z-10 flex shrink-0 items-center border-r bg-background"
                        style={{ width: labelWidth }}
                      >
                        <Button
                          variant="ghost"
                          className="h-9 min-w-0 flex-1 justify-start gap-2 rounded-none px-3 text-xs"
                          aria-expanded={entry.expanded}
                          onClick={() => onToggleGroup(entry.id)}
                        >
                          {entry.expanded ? (
                            <IconChevronDown className="size-3 text-muted-foreground" />
                          ) : (
                            <IconChevronRight className="size-3 text-muted-foreground" />
                          )}
                          {entry.project && (
                            <span
                              aria-hidden
                              className="size-2 shrink-0 rounded-full bg-primary"
                            />
                          )}
                          <span className="truncate">{entry.name}</span>
                          <span className="font-normal text-muted-foreground">
                            {entry.count}
                          </span>
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </ScrollArea.Viewport>
      <ScrollArea.Bar
        orientation="horizontal"
        onPointerDownCapture={calendar.onScrollbarGrab}
        onPointerUpCapture={calendar.onScrollbarRelease}
        onPointerCancelCapture={calendar.onScrollbarRelease}
        onLostPointerCapture={calendar.onScrollbarRelease}
        className="z-30 h-3 bg-muted"
      />
      <ScrollArea.Bar orientation="vertical" className="z-30" />
    </ScrollArea.Root>
  );
};
