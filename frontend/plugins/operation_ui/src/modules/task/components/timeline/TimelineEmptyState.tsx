import { differenceInCalendarDays, format, isSameMonth } from 'date-fns';
import { Button } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { TimelinePeriod } from './useTimelineWindow';

interface TimelineEmptyStateProps {
  width: number;
  period: TimelinePeriod;
  searching: boolean;
  onClearSearch?: () => void;
  onZoom?: () => void;
  onToday: () => void;
}

export const TimelineEmptyState = ({
  width,
  period,
  searching,
  onClearSearch,
  onZoom,
  onToday,
}: TimelineEmptyStateProps) => {
  const { t } = useTranslation('operation');
  const today = new Date();
  const showToday =
    !searching &&
    (today < period.start || differenceInCalendarDays(today, period.end) > 0);
  return (
    <div
      className="sticky left-0 flex h-full flex-col items-start justify-center gap-1 border-b bg-background px-3 text-xs text-muted-foreground"
      style={{ width }}
    >
      {searching
        ? t('timeline-no-search-results', {
            defaultValue: 'No tasks match your search.',
          })
        : isSameMonth(period.start, period.end)
          ? t('timeline-empty-period', {
              defaultValue: 'No scheduled tasks in {{period}}.',
              period: format(period.start, 'MMMM yyyy'),
            })
          : t('timeline-empty-dates', {
              defaultValue: 'No tasks scheduled for these dates.',
            })}
      <div className="flex items-center gap-3">
        {onClearSearch && (
          <Button
            variant="link"
            size="sm"
            className="h-6 p-0"
            onClick={onClearSearch}
          >
            {t('timeline-clear-search', {
              defaultValue: 'Clear search',
            })}
          </Button>
        )}
        {onZoom && (
          <Button variant="link" size="sm" className="h-6 p-0" onClick={onZoom}>
            {t('timeline-zoom-to-tasks', {
              defaultValue: 'Zoom to scheduled tasks',
            })}
          </Button>
        )}
        {showToday && (
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-1"
            onClick={onToday}
          >
            {t('timeline-today', { defaultValue: 'Today' })}
          </Button>
        )}
      </div>
    </div>
  );
};
