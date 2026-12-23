import { cn, Empty, Skeleton } from 'erxes-ui';
import type { ReactNode } from 'react';

/**
 * The frame every home dashboard tile draws: a header with the title, how many there are and an
 * optional action, and a body that scrolls inside the tile's grid size. A `flush` body has rows
 * that reach the frame.
 */
export const DashboardWidgetCard = ({
  action,
  children,
  count = 0,
  flush = false,
  title,
}: Readonly<{
  action?: ReactNode;
  children: ReactNode;
  count?: number;
  flush?: boolean;
  title: string;
}>) => (
  <section className="flex h-full min-w-0 flex-col overflow-hidden rounded-xl border bg-card shadow-xs">
    <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b px-4">
      <div className="flex min-w-0 items-center gap-2">
        <h2 className="truncate text-sm font-semibold">{title}</h2>
        {count > 0 && (
          <span className="min-w-5 rounded-full bg-warning/15 px-1.5 text-center text-xs leading-5 font-medium text-warning-text tabular-nums">
            {count}
          </span>
        )}
      </div>
      {action}
    </header>
    <div
      className={cn(
        'styled-scroll @container flex min-h-0 flex-1 flex-col overflow-y-auto',
        !flush && 'p-2',
      )}
    >
      {children}
    </div>
  </section>
);

export const DashboardWidgetEmptyState = ({ children }: Readonly<{ children: string }>) => (
  <Empty size="sm">
    <Empty.Description>{children}</Empty.Description>
  </Empty>
);

export const DashboardWidgetListSkeleton = () => (
  <div className="flex flex-col gap-2 p-2">
    {[0, 1, 2].map((index) => (
      <Skeleton key={index} className="h-6 w-full" />
    ))}
  </div>
);
