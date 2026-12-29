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
  highlight = false,
  title,
}: Readonly<{
  action?: ReactNode;
  children: ReactNode;
  count?: number;
  flush?: boolean;
  highlight?: boolean;
  title: string;
}>) => (
  <section
    className={cn(
      'home-panel flex h-full min-w-0 flex-col overflow-hidden rounded-2xl',
      highlight && 'border-warning/35!',
    )}
  >
    <header
      className={cn(
        'flex h-13 shrink-0 items-center justify-between gap-2 border-b border-foreground/[0.06] px-4',
        highlight && 'bg-warning/[0.06]',
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <h2 className="truncate text-sm font-semibold tracking-tight text-foreground">{title}</h2>
        {count > 0 && (
          // A new count is a new badge, so it pops in.
          <span
            key={count}
            className="inline-flex icon-pop min-w-5 items-center justify-center rounded-full border border-warning/35 bg-warning/15 px-1.5 text-center text-xs leading-5 font-semibold text-warning-text tabular-nums"
          >
            {count}
          </span>
        )}
      </div>
      {action}
    </header>
    <div
      className={cn(
        'styled-scroll @container flex min-h-0 flex-1 flex-col overflow-y-auto',
        !flush && 'p-3',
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
  <div className="flex flex-col gap-2.5 p-2">
    {[0, 1, 2].map((index) => (
      <Skeleton key={index} className="h-14 w-full" />
    ))}
  </div>
);
