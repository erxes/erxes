import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core';
import {
  restrictToHorizontalAxis,
  restrictToParentElement,
  restrictToVerticalAxis,
} from '@dnd-kit/modifiers';
import {
  horizontalListSortingStrategy,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { cn, ContextMenu, TabButton, useSortList, useSortRoleDescription } from 'erxes-ui';
import { type KeyboardEvent, type ReactNode, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { usePointerSortSensors } from '~/lib/sortSensors';
import type { NavApp } from './apps';
import {
  focusTabByKey,
  handleTabKey,
  middleClickToClose,
  TabCloseButton,
  TabIcon,
  TabMenu,
  type TabMenuActions,
} from './CoreTabAppTabParts';
import { CoreTabTooltip } from './CoreTabTooltip';
import { useCoreTabVertical } from './coreTabSide';

const CoreTabAppTab = ({
  app,
  active,
  tabbable,
  onSelect,
  onClose,
  onKeyDown,
  ...menu
}: TabMenuActions & {
  app: NavApp;
  active: boolean;
  /** The one tab Tab stops on: the active one, else the first (Settings has no app tab). */
  tabbable: boolean;
  onSelect: () => void;
  onClose: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'navigation' });
  const vertical = useCoreTabVertical();

  const { attributes, isDragging, listeners, setNodeRef, transform, transition } = useSortable({
    id: app.id,
    attributes: { roleDescription: useSortRoleDescription() },
  });

  const ref = useRef<HTMLDivElement | null>(null);
  const closeLabel = t('close-tab', { page: app.label, defaultValue: `Close ${app.label}` });

  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active]);

  // The drag moves this wrapper, so the tab keeps its own colour transitions.
  const tab = (
    <div
      ref={setNodeRef}
      className={cn('sortable shrink-0', isDragging && 'z-10')}
      style={{
        '--sortable-transform': CSS.Transform.toString(transform),
        '--sortable-transition': transition,
      }}
    >
      <ContextMenu>
        <ContextMenu.Trigger
          {...attributes}
          {...listeners}
          {...middleClickToClose(listeners, onClose)}
          ref={ref}
          role="tab"
          aria-selected={active}
          tabIndex={tabbable ? 0 : -1}
          title={vertical ? undefined : app.label}
          aria-label={vertical ? app.label : undefined}
          data-active={active}
          render={
            // A rail has room for the icon only: a square pill, its label in a tooltip.
            <TabButton
              render={<div />}
              variant={vertical ? 'pill' : 'raised'}
              active={active}
              dragging={isDragging}
              className={cn('group/tab', vertical ? 'size-8 justify-center' : 'min-w-24 max-w-48')}
            />
          }
          onClick={onSelect}
          onKeyDown={(event) => handleTabKey(event, { onSelect, onClose, onKeyDown })}
        >
          <TabIcon icon={app.icon} active={active} dragging={isDragging} />
          {!vertical && (
            <>
              <span className="min-w-0 flex-1 truncate">{app.label}</span>
              <TabCloseButton label={closeLabel} active={active} onClose={onClose} />
            </>
          )}
        </ContextMenu.Trigger>
        <TabMenu closeLabel={closeLabel} onClose={onClose} {...menu} />
      </ContextMenu>
    </div>
  );

  return vertical ? <CoreTabTooltip label={app.label}>{tab}</CoreTabTooltip> : tab;
};

/** Browser-like app tabs: click to switch, × or middle click to close, drag to reorder. */
export const CoreTabAppTabs = ({
  tabs,
  activeId,
  onSelect,
  onClose,
  onCloseOthers,
  onCloseToRight,
  onMove,
  extraTab,
}: {
  tabs: NavApp[];
  activeId?: string;
  /** A tab after the apps', open now, so it is the one Tab stops on. */
  extraTab?: ReactNode;
  onSelect: (app: NavApp) => void;
  onClose: (id: string) => void;
  onCloseOthers: (id: string) => void;
  onCloseToRight: (id: string) => void;
  onMove: (fromId: string, toId: string) => void;
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'navigation' });
  const listRef = useRef<HTMLDivElement | null>(null);
  const vertical = useCoreTabVertical();

  const sensors = usePointerSortSensors();

  const sortList = useSortList((id) => tabs.find((tab) => tab.id === id)?.label ?? String(id), {
    pointer: true,
  });

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) onMove(String(active.id), String(over.id));
  };

  const firstId = extraTab ? undefined : tabs[0]?.id;
  const tabbableId = tabs.some((tab) => tab.id === activeId) ? activeId : firstId;
  const count = tabs.length + (extraTab ? 1 : 0);

  return (
    <DndContext
      {...sortList}
      autoScroll={false}
      collisionDetection={closestCenter}
      modifiers={[
        vertical ? restrictToVerticalAxis : restrictToHorizontalAxis,
        restrictToParentElement,
      ]}
      sensors={sensors}
      onDragEnd={handleDragEnd}
    >
      <div
        ref={listRef}
        role="tablist"
        aria-label={t('plugins', 'Apps')}
        aria-orientation={vertical ? 'vertical' : 'horizontal'}
        className={cn(
          'hide-scroll flex flex-1 items-center gap-1',
          vertical ? 'min-h-0 flex-col overflow-y-auto' : 'min-w-0 overflow-x-auto',
        )}
      >
        <SortableContext
          items={tabs.map((tab) => tab.id)}
          strategy={vertical ? verticalListSortingStrategy : horizontalListSortingStrategy}
        >
          {tabs.map((app, index) => (
            <CoreTabAppTab
              key={app.id}
              app={app}
              active={app.id === activeId}
              tabbable={app.id === tabbableId}
              canCloseOthers={tabs.length > 1}
              canCloseToRight={index < tabs.length - 1}
              onSelect={() => onSelect(app)}
              onClose={() => onClose(app.id)}
              onCloseOthers={() => onCloseOthers(app.id)}
              onCloseToRight={() => onCloseToRight(app.id)}
              onKeyDown={(event) => focusTabByKey(listRef, event, { index, count, vertical })}
            />
          ))}
        </SortableContext>
        {extraTab}
      </div>
    </DndContext>
  );
};
