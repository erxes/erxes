import { cn } from 'erxes-ui';
import type { ReactNode } from 'react';
import {
  DASHBOARD_EDIT_STACK_BELOW_WIDTH,
  DASHBOARD_GRID_GAP,
  DASHBOARD_ROW_HEIGHT,
  DASHBOARD_STACK_BELOW_WIDTH,
} from '../constants/dashboardGrid';
import { useDashboard } from '../context/DashboardProvider';
import { useContainerWidth } from '../hooks/useContainerWidth';
import { useDashboardGrid } from '../hooks/useDashboardGrid';
import type { TDashboardItem } from '../types/dashboardTypes';
import { DashboardTile } from './DashboardTile';

const tileHeight = (rows: number) => rows * DASHBOARD_ROW_HEIGHT + (rows - 1) * DASHBOARD_GRID_GAP;

/** A tile's place on the grid: its column and row, and how many of each it spans. */
const GridCell = ({
  item: { x, y, w, h },
  at = 0,
  className,
  children,
}: {
  item: Pick<TDashboardItem, 'x' | 'y' | 'w' | 'h'>;
  /** Its turn to settle in. */
  at?: number;
  className?: string;
  children?: ReactNode;
}) => (
  <div
    className={cn('col-start-(--x) col-span-(--w) row-start-(--y) row-span-(--h)', className)}
    style={{ '--x': x + 1, '--y': y + 1, '--w': w, '--h': h, '--step-index': at }}
  >
    {children}
  </div>
);

export const HomeDashboard = () => {
  const { width, containerRef, mounted } = useContainerWidth<HTMLDivElement>();
  const { isEditing } = useDashboard();

  const { tiles, dropPreview, activeId, onMoveStart, onResizeStart, dropHandlers } =
    useDashboardGrid(containerRef, width);

  const isStacked =
    width < (isEditing ? DASHBOARD_EDIT_STACK_BELOW_WIDTH : DASHBOARD_STACK_BELOW_WIDTH);

  const renderContent = () => {
    if (isStacked) {
      return (
        <div className="flex flex-col gap-4">
          {tiles.map(({ item, widget }, at) => (
            <div
              key={item.id}
              className="h-(--tile-height) tile-enter"
              style={{ '--tile-height': `${tileHeight(item.h)}px`, '--step-index': at }}
            >
              <DashboardTile item={item} widget={widget} />
            </div>
          ))}
        </div>
      );
    }

    return (
      <div
        {...(isEditing ? dropHandlers : {})}
        className={cn(
          'grid grid-cols-12 auto-rows-10 gap-4',
          isEditing &&
            'min-h-96 rounded-2xl outline-2 outline-offset-8 outline-dashed outline-border',
          activeId && 'select-none',
        )}
      >
        {tiles.map(({ item, widget }, at) => (
          <GridCell
            key={item.id}
            item={item}
            at={at}
            className={cn(
              'min-w-0 tile-enter',
              activeId === item.id && 'z-20 opacity-90 shadow-lg',
            )}
          >
            <DashboardTile
              item={item}
              widget={widget}
              handlers={isEditing ? { onMoveStart, onResizeStart } : undefined}
            />
          </GridCell>
        ))}
        {dropPreview && (
          <GridCell
            item={dropPreview}
            className="pointer-events-none rounded-2xl border-2 border-dashed border-primary/50 bg-primary/10"
          />
        )}
      </div>
    );
  };

  return <div ref={containerRef}>{mounted && renderContent()}</div>;
};
