import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core';
import { restrictToHorizontalAxis, restrictToParentElement } from '@dnd-kit/modifiers';
import { horizontalListSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { cn, Tabs, useSortList } from 'erxes-ui';
import { usePointerSortSensors } from '~/lib/sortSensors';
import type { IRecordSidePanelTab } from './recordSidePanelTypes';
import { useRelationTabOrder } from './relationTabOrder';

/** One tab's trigger; a plugin's relation tab drags. Full row height, so the underline lands on the row's border. */
const PanelTabTrigger = ({ tab, compact }: { tab: IRecordSidePanelTab; compact: boolean }) => {
  const { isDragging, listeners, setNodeRef, transform, transition } = useSortable({
    id: tab.value,
    disabled: !tab.sortable,
  });

  return (
    // The drag moves this wrapper (a grid, so the trigger fills it), and only the pointer
    // listeners: the trigger keeps its tab role, arrow keys and own transitions.
    <div
      ref={setNodeRef}
      {...listeners}
      className={cn('sortable grid', isDragging && 'relative z-10 bg-background')}
      style={{
        '--sortable-transform': CSS.Transform.toString(transform),
        '--sortable-transition': transition,
      }}
    >
      <Tabs.Trigger
        value={tab.value}
        data-panel-tab={tab.value}
        size={compact ? 'compact' : 'default'}
      >
        <tab.icon className={cn('size-4 shrink-0', compact && 'hidden')} aria-hidden="true" />
        <span>{tab.label}</span>
      </Tabs.Trigger>
    </div>
  );
};

/**
 * The shown tabs. Plugin relation tabs drag among themselves; Detail, Fields and Activity stay
 * where core puts them. The order is the member's, on every record. The drag's live region sits
 * beside the tab list, as a tablist may only hold tabs.
 */
export const PanelTabList = ({
  label,
  tabs,
  compact,
}: {
  label: string;
  tabs: IRecordSidePanelTab[];
  compact: boolean;
}) => {
  const order = useRelationTabOrder();
  const sensors = usePointerSortSensors();
  const sortable = tabs.filter((tab) => tab.sortable).map((tab) => tab.value);

  const sortList = useSortList((id) => tabs.find((tab) => tab.value === id)?.label ?? String(id), {
    pointer: true,
  });

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (over) order.move(sortable, String(active.id), String(over.id));
  };

  return (
    <DndContext
      {...sortList}
      autoScroll={false}
      collisionDetection={closestCenter}
      modifiers={[restrictToHorizontalAxis, restrictToParentElement]}
      sensors={sensors}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={sortable} strategy={horizontalListSortingStrategy}>
        <Tabs.List aria-label={label} variant="flush" className="h-full min-w-0">
          {tabs.map((tab) => (
            <PanelTabTrigger key={tab.value} tab={tab} compact={compact} />
          ))}
        </Tabs.List>
      </SortableContext>
    </DndContext>
  );
};
