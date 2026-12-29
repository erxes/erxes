import type { AutomationSchedule } from '@erxes/core-contract';
import { IconBolt, IconClock } from '@tabler/icons-react';
import { scheduleText } from '~/modules/automations/scheduleText';

/** Centered pill banner marking an automated workflow run in chat. */
export const AutomationDivider = ({
  name,
  schedule,
  dayLabel,
}: {
  name: string;
  schedule: AutomationSchedule | null;
  dayLabel?: string | undefined;
}) => (
  <div className="relative flex items-center justify-center px-8 py-3">
    <span className="absolute inset-x-5 top-1/2 h-px bg-border" />
    <span className="relative flex max-w-full items-center gap-1.5 rounded-full border bg-background px-3 py-0.5 text-xs font-medium text-foreground shadow-xs">
      <IconBolt className="size-3.5 shrink-0 text-primary-text" aria-hidden="true" />
      <span className="truncate">{name}</span>
      {schedule && (
        <span className="flex shrink-0 items-center gap-1 font-normal text-muted-foreground">
          <span aria-hidden="true">·</span>
          <IconClock className="size-3 shrink-0" aria-hidden="true" />
          <span>{scheduleText(schedule)}</span>
        </span>
      )}
      {dayLabel && <span className="shrink-0 font-normal text-muted-foreground">· {dayLabel}</span>}
    </span>
  </div>
);
