import { IconGripVertical, IconX } from '@tabler/icons-react';
import { Button, Spinner } from 'erxes-ui';
import { type PointerEvent, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { DashboardWidgetCard } from '../../components/DashboardWidgetCard';
import { useDashboard } from '../context/DashboardProvider';
import { useDashboardWidgetText } from '../hooks/useDashboardWidgetText';
import type {
  TDashboardItem,
  TDashboardWidgetDefinition,
  TResizeAxis,
} from '../types/dashboardTypes';
import { DASHBOARD_RESIZE_AXES, DashboardResizeHandle } from './DashboardResizeHandle';
import { DashboardTileErrorBoundary } from './DashboardTileCrashState';

export type TDashboardTileHandlers = {
  onMoveStart: (event: PointerEvent, item: TDashboardItem) => void;
  onResizeStart: (event: PointerEvent, item: TDashboardItem, axis: TResizeAxis) => void;
};

// Pointer presses on the tile's buttons must not start a drag.
const stop = (event: PointerEvent) => event.stopPropagation();

const DashboardTileEditOverlay = ({
  item,
  widget,
  handlers,
}: {
  item: TDashboardItem;
  widget: TDashboardWidgetDefinition;
  handlers: TDashboardTileHandlers;
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'home' });
  const { removeItem } = useDashboard();
  const getText = useDashboardWidgetText();

  return (
    <>
      {/* The whole tile drags while editing, so its content can't be clicked */}
      <div
        onPointerDown={(event) => handlers.onMoveStart(event, item)}
        className="absolute inset-0 z-10 cursor-move touch-none rounded-2xl bg-background/45 ring-2 ring-primary/45 backdrop-blur-xs"
      >
        {/* Covers the tile's own header, whose actions can't be used now */}
        <div className="absolute inset-x-0 top-0 flex h-13 items-center gap-2 rounded-t-2xl border-b border-foreground/10 bg-card/95 px-3">
          <IconGripVertical className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">
            {getText(widget).label}
          </span>
          <div onPointerDown={stop}>
            <Button
              variant="secondary"
              size="icon"
              tone="destructive"
              aria-label={t('dashboard.remove')}
              onClick={() => removeItem(item.id)}
            >
              <IconX />
            </Button>
          </div>
        </div>
      </div>
      {DASHBOARD_RESIZE_AXES.map((axis) => (
        <DashboardResizeHandle
          key={axis}
          axis={axis}
          onPointerDown={(event) => handlers.onResizeStart(event, item, axis)}
        />
      ))}
    </>
  );
};

export const DashboardTile = ({
  item,
  widget,
  handlers,
}: {
  item: TDashboardItem;
  widget: TDashboardWidgetDefinition;
  // Present while editing on the grid (not in the stacked narrow layout).
  handlers?: TDashboardTileHandlers;
}) => {
  const { Component } = widget;
  const getText = useDashboardWidgetText();

  // A plugin's widget may be lazy.
  const content = (
    <Suspense
      fallback={
        <div className="flex h-full items-center justify-center">
          <Spinner size="sm" />
        </div>
      }
    >
      <Component />
    </Suspense>
  );

  return (
    <div className="relative h-full">
      <DashboardTileErrorBoundary>
        {/* Core frames a plugin's widget, so every tile has the same header */}
        {widget.plugin ? (
          <DashboardWidgetCard title={getText(widget).label}>{content}</DashboardWidgetCard>
        ) : (
          content
        )}
      </DashboardTileErrorBoundary>
      {handlers && <DashboardTileEditOverlay item={item} widget={widget} handlers={handlers} />}
    </div>
  );
};
