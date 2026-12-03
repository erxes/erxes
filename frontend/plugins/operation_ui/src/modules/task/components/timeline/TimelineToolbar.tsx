import { useMemo, useState } from 'react';
import { Button, Input, Popover, Select, ToggleGroup } from 'erxes-ui';
import {
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconSearch,
  IconArrowsMaximize,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import type { TimelineScale } from './timelineWindow';

export type TimelineGrouping = 'project' | 'none';
export type TimelineOrder = 'start' | 'due' | 'name';

interface PeriodPickerProps {
  period: { start: Date; end: Date };
  onMonth: (date: Date) => void;
  canFit: boolean;
  onFit: () => void;
}

const PeriodPicker = ({
  period,
  onMonth,
  canFit,
  onFit,
}: PeriodPickerProps) => {
  const { t, i18n } = useTranslation('operation');
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(period.start.getFullYear());
  const locale = i18n.resolvedLanguage;
  const rangeFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
    [locale],
  );
  const monthFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: 'short' }),
    [locale],
  );
  const pickerLabel = t('timeline-choose-month', {
    defaultValue: 'Choose month and year',
  });
  return (
    <Popover
      open={open}
      onOpenChange={(value) => {
        if (value) setYear(period.start.getFullYear());
        setOpen(value);
      }}
    >
      <Popover.Trigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 min-w-0"
          title={pickerLabel}
        >
          <span className="truncate">
            {rangeFormat.formatRange(period.start, period.end)}
          </span>
          <IconChevronDown aria-hidden className="size-3" />
          <span className="sr-only">{pickerLabel}</span>
        </Button>
      </Popover.Trigger>
      <Popover.Content aria-label={pickerLabel} className="w-56 p-2">
        <div className="mb-1 flex items-center justify-between">
          <Button
            size="icon"
            variant="ghost"
            aria-label={t('timeline-previous-year', {
              defaultValue: 'Previous year',
            })}
            onClick={() => setYear(year - 1)}
          >
            <IconChevronLeft aria-hidden />
          </Button>
          <span className="text-sm font-medium" aria-live="polite">
            {year}
          </span>
          <Button
            size="icon"
            variant="ghost"
            aria-label={t('timeline-next-year', { defaultValue: 'Next year' })}
            onClick={() => setYear(year + 1)}
          >
            <IconChevronRight aria-hidden />
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {Array.from({ length: 12 }, (_, month) => {
            const date = new Date(year, month, 1);
            const selected =
              year === period.start.getFullYear() &&
              month === period.start.getMonth();
            return (
              <Button
                key={month}
                size="sm"
                variant={selected ? 'secondary' : 'ghost'}
                aria-pressed={selected}
                onClick={() => {
                  onMonth(date);
                  setOpen(false);
                }}
              >
                {monthFormat.format(date)}
              </Button>
            );
          })}
        </div>
        <div className="mt-2 border-t pt-2">
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start"
            disabled={!canFit}
            onClick={() => {
              onFit();
              setOpen(false);
            }}
          >
            <IconArrowsMaximize aria-hidden className="size-4" />
            {t('timeline-zoom-to-tasks', {
              defaultValue: 'Zoom to scheduled tasks',
            })}
          </Button>
        </div>
      </Popover.Content>
    </Popover>
  );
};

const SCALE_UNIT = {
  days: 'day',
  weeks: 'week',
  months: 'month',
  fit: 'period',
};

export const TimelineToolbar = ({
  search,
  onSearch,
  grouping,
  onGrouping,
  order,
  onOrder,
  scale,
  onScale,
  projectId,
  canFit,
  onFit,
  onToday,
  onPrevious,
  onNext,
  period,
  onMonth,
}: PeriodPickerProps & {
  search: string;
  onSearch: (value: string) => void;
  grouping: TimelineGrouping;
  onGrouping: (value: TimelineGrouping) => void;
  order: TimelineOrder;
  onOrder: (value: TimelineOrder) => void;
  scale: TimelineScale;
  onScale: (value: Exclude<TimelineScale, 'fit'>) => void;
  projectId?: string;
  onToday: () => void;
  onPrevious: () => void;
  onNext: () => void;
}) => {
  const { t } = useTranslation('operation');
  const unit = SCALE_UNIT[scale];
  const previous = t(`timeline-previous-${unit}`, {
    defaultValue: `Previous ${unit}`,
  });
  const next = t(`timeline-next-${unit}`, { defaultValue: `Next ${unit}` });
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2">
      <div className="relative mr-auto w-48 min-w-32">
        <IconSearch
          aria-hidden
          className="pointer-events-none absolute left-2 top-1.5 size-4 text-muted-foreground"
        />
        <Input
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          type="search"
          className="h-7 pl-7 text-xs"
          placeholder={t('timeline-search', { defaultValue: 'Search tasks' })}
          aria-label={t('timeline-search', { defaultValue: 'Search tasks' })}
        />
      </div>
      <Select
        value={order}
        onValueChange={(value) => {
          if (value === 'start' || value === 'due' || value === 'name')
            onOrder(value);
        }}
      >
        <Select.Trigger
          className="h-7 w-auto gap-2 px-2 text-xs shadow-none"
          aria-label={t('timeline-sort', { defaultValue: 'Sort tasks' })}
        >
          <span>
            {t('timeline-sort', { defaultValue: 'Sort' })}: <Select.Value />
          </span>
        </Select.Trigger>
        <Select.Content>
          <Select.Item value="start">{t('start-date')}</Select.Item>
          <Select.Item value="due">{t('due-date')}</Select.Item>
          <Select.Item value="name">{t('name')}</Select.Item>
        </Select.Content>
      </Select>
      <ToggleGroup
        type="single"
        value={scale}
        onValueChange={(value) => {
          if (value === 'days' || value === 'weeks' || value === 'months')
            onScale(value);
        }}
        aria-label={t('timeline-scale', { defaultValue: 'Timeline scale' })}
        className="gap-0"
      >
        <ToggleGroup.Item value="days" className="h-7 px-2 text-xs">
          {t('timeline-days', { defaultValue: 'Days' })}
        </ToggleGroup.Item>
        <ToggleGroup.Item value="weeks" className="h-7 px-2 text-xs">
          {t('timeline-weeks', { defaultValue: 'Weeks' })}
        </ToggleGroup.Item>
        <ToggleGroup.Item value="months" className="h-7 px-2 text-xs">
          {t('timeline-months', { defaultValue: 'Months' })}
        </ToggleGroup.Item>
      </ToggleGroup>
      {!projectId && (
        <Select
          value={grouping}
          onValueChange={(value) => {
            if (value === 'project' || value === 'none') onGrouping(value);
          }}
        >
          <Select.Trigger
            className="h-7 w-auto gap-2 border px-2 text-xs shadow-none"
            aria-label={t('timeline-grouping', { defaultValue: 'Group tasks' })}
          >
            <span>
              {t('timeline-group', { defaultValue: 'Group' })}: <Select.Value />
            </span>
          </Select.Trigger>
          <Select.Content>
            <Select.Item value="project">{t('project')}</Select.Item>
            <Select.Item value="none">
              {t('timeline-no-grouping', { defaultValue: 'None' })}
            </Select.Item>
          </Select.Content>
        </Select>
      )}
      <div className="flex max-w-full items-center">
        <Button
          variant="ghost"
          size="icon"
          className="size-7 shrink-0"
          onClick={onPrevious}
          aria-label={previous}
          title={previous}
        >
          <IconChevronLeft aria-hidden className="size-4" />
        </Button>
        <PeriodPicker
          period={period}
          onMonth={onMonth}
          canFit={canFit}
          onFit={onFit}
        />
        <Button
          variant="ghost"
          size="icon"
          className="size-7 shrink-0"
          onClick={onNext}
          aria-label={next}
          title={next}
        >
          <IconChevronRight aria-hidden className="size-4" />
        </Button>
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs"
        onClick={onToday}
      >
        {t('timeline-today', { defaultValue: 'Today' })}
      </Button>
    </div>
  );
};
