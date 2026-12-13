import { addDays, differenceInCalendarDays, format, isWeekend } from 'date-fns';
import { Button, cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import {
  getTimelineMonths,
  getTimelineTicks,
  type TimelineWindow,
} from './timelineWindow';

export const TIMELINE_HEADER_HEIGHT = 52;

export const TimelineCalendarHeader = ({
  window,
  visible,
  dayWidth,
  labelWidth,
  canCreate,
  onCreate,
}: {
  window: TimelineWindow;
  visible?: { start: Date; end: Date };
  dayWidth: number;
  labelWidth: number;
  canCreate: boolean;
  onCreate: (date: Date) => void;
}) => {
  const { t } = useTranslation('operation');
  const todayOffset = differenceInCalendarDays(new Date(), window.start);
  return (
    <div
      className="sticky top-0 z-20 flex border-b bg-background"
      style={{ height: TIMELINE_HEADER_HEIGHT }}
    >
      <div
        className="sticky left-0 z-30 flex shrink-0 items-end border-r bg-background px-3 pb-2 text-xs text-muted-foreground"
        style={{ width: labelWidth }}
      >
        {t('task', { defaultValue: 'Task' })}
      </div>
      <div>
        <div className="flex h-6 border-b border-border/50">
          {getTimelineMonths(window).map((month) => (
            <div
              key={month.offset}
              className="relative shrink-0 overflow-hidden text-xs font-medium leading-6 after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-border/50"
              style={{ width: month.days * dayWidth }}
              title={format(month.date, 'MMMM yyyy')}
            >
              <span className="block truncate px-2">
                {format(
                  month.date,
                  month.days * dayWidth < 110 ? 'MMM yyyy' : 'MMMM yyyy',
                )}
              </span>
            </div>
          ))}
        </div>
        <div className="relative flex h-7">
          {getTimelineTicks(window, dayWidth).map((tick) => {
            const isToday = tick.days === 1 && tick.offset === todayOffset;
            const className = cn(
              'relative flex h-7 shrink-0 items-center justify-start overflow-hidden rounded-none border-0 p-0 text-[11px] font-normal text-muted-foreground shadow-none after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-border/40',
              tick.days === 1 && isWeekend(tick.date) && 'bg-muted/30',
              isToday && 'bg-primary/10 font-semibold text-primary',
            );
            const label = format(tick.date, tick.days === 1 ? 'd' : 'MMM d');
            return canCreate ? (
              <Button
                key={tick.offset}
                variant="ghost"
                aria-current={isToday ? 'date' : undefined}
                className={className}
                style={{ width: tick.days * dayWidth }}
                tabIndex={
                  visible &&
                  (tick.date > visible.end ||
                    addDays(tick.date, tick.days - 1) < visible.start)
                    ? -1
                    : 0
                }
                onClick={() => onCreate(tick.date)}
                title={t('timeline-create-date', {
                  defaultValue: 'Add task on {{date}}',
                  date: format(tick.date, 'EEEE, MMM d, yyyy'),
                })}
              >
                <span className="block min-w-0 w-full truncate px-1">
                  {label}
                </span>
              </Button>
            ) : (
              <div
                key={tick.offset}
                aria-current={isToday ? 'date' : undefined}
                className={className}
                style={{ width: tick.days * dayWidth }}
                title={format(tick.date, 'EEEE, MMM d, yyyy')}
              >
                <span className="block min-w-0 w-full truncate px-1">
                  {label}
                </span>
              </div>
            );
          })}
          {todayOffset >= 0 && todayOffset < window.dayCount && (
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-0 h-0.5 rounded-full bg-primary"
              style={{
                left: todayOffset * dayWidth,
                width: Math.max(2, dayWidth),
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
};
