import { IconChevronDown } from '@tabler/icons-react';
import { Button, cn, DropdownMenu, Tabs } from 'erxes-ui';
import { type ReactNode, type Ref, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PanelTabList } from './PanelTabList';
import type { IRecordSidePanelTab } from './recordSidePanelTypes';
import { leadWith } from './tabOrder';
import type { RecordColumns } from './useRecordColumns';
import { useTabFit } from './useTabFit';

export const DETAIL_TAB = 'detail';
export const ACTIVITY_TAB = 'activity';

/** The tabs shown at most; the rest wait behind "+N More", as do those the row has no room for. */
const VISIBLE_TABS = 8;

/** The tab triggers that fit, and a "+N More" menu with the rest. */
const TabBar = ({
  barRef,
  className,
  visible,
  overflow,
  compact,
  onValueChange,
}: {
  barRef: Ref<HTMLDivElement>;
  className?: string;
  visible: IRecordSidePanelTab[];
  overflow: IRecordSidePanelTab[];
  compact: boolean;
  onValueChange: (value: string) => void;
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });

  return (
    // Never wider than its container: a tab kept moves others into More instead of widening the
    // panel's holder.
    <div
      ref={barRef}
      className={cn(
        'flex h-10 min-w-0 flex-none items-center gap-1 overflow-hidden border-b bg-background px-2',
        className,
      )}
    >
      <PanelTabList label={t('navigation', 'Record navigation')} tabs={visible} compact={compact} />
      {overflow.length > 0 && (
        <DropdownMenu>
          <DropdownMenu.Trigger render={<Button variant="ghost" size="sm" tone="muted" />}>
            {t('more', '+{{count}} More', { count: overflow.length })}
            <IconChevronDown />
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="start">
            {overflow.map((tab) => (
              <DropdownMenu.Item key={tab.value} onClick={() => onValueChange(tab.value)}>
                <tab.icon />
                {tab.label}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu>
      )}
    </div>
  );
};

/** One tab's content; on a page with columns, Detail keeps the first one. */
const TabContent = ({
  tab,
  ownColumn,
  columns,
  keepMounted,
}: {
  tab: IRecordSidePanelTab;
  ownColumn: boolean;
  columns: boolean;
  keepMounted: boolean;
}) => (
  <Tabs.Content
    value={tab.value}
    keepMounted={keepMounted}
    // Detail's column shows beside the selected tab, so it is never hidden.
    hidden={ownColumn ? false : undefined}
    inert={ownColumn ? false : undefined}
    // A quick fade when switching tabs or opening another record in the panel; a record's page
    // opens without one.
    fade={!columns}
    className={cn(
      'min-h-0 min-w-0 flex-1 flex-col',
      ownColumn
        ? 'col-start-1 row-span-3 row-start-1 flex'
        : 'not-data-hidden:flex data-hidden:hidden',
      columns && !ownColumn && 'col-start-2 row-start-3',
    )}
  >
    {ownColumn ? (
      <div className="flex min-h-0 flex-1 flex-col border-r">{tab.content}</div>
    ) : (
      tab.content
    )}
  </Tabs.Content>
);

/** The tabs that show: an active tab picked from More takes the last visible slot. */
const visibleTabs = (tabs: IRecordSidePanelTab[], shownCount: number, selected: string) => {
  const activeIndex = tabs.findIndex((tab) => tab.value === selected);
  const activeTab = tabs[activeIndex];

  return activeTab && activeIndex >= shownCount
    ? [...tabs.slice(0, shownCount - 1), activeTab]
    : tabs.slice(0, shownCount);
};

/**
 * A record's heading and its tabs, `tabs` starting with Detail. In one column the heading tops
 * the tab row; with more, Detail has a column of its own and `related` the last. Visited tabs
 * stay mounted, so an editor keeps what it holds.
 */
export const RecordSidePanelTabs = ({
  ref,
  columns,
  heading,
  tabs,
  related,
  value,
  onValueChange,
  pageTab,
}: {
  ref: Ref<HTMLDivElement>;
  columns: RecordColumns;
  heading: ReactNode;
  tabs: IRecordSidePanelTab[];
  /** The third column. */
  related: ReactNode;
  value: string;
  onValueChange: (value: string) => void;
  pageTab?: string;
}) => {
  const split = columns > 1;

  const bar = leadWith(
    split ? tabs.filter((tab) => tab.value !== DETAIL_TAB) : tabs,
    pageTab,
    DETAIL_TAB,
  );

  // Detail is always in view on a page, so the first tab beside it is the open one.
  const selected = split && value === DETAIL_TAB ? (bar[0]?.value ?? value) : value;
  const [visited, setVisited] = useState<string[]>([]);

  if (!visited.includes(selected)) setVisited([...visited, selected]);

  const { barRef, fitCount, compact } = useTabFit({
    tabValues: bar.map((tab) => tab.value),
    visibleCount: VISIBLE_TABS,
  });

  const visible = visibleTabs(bar, fitCount, selected);

  return (
    <Tabs
      ref={ref}
      value={selected}
      onValueChange={onValueChange}
      className={cn(
        'min-h-0 min-w-0 flex-1',
        split ? 'grid grid-rows-record' : 'flex flex-col',
        split && (related ? 'grid-cols-record-related' : 'grid-cols-record'),
      )}
    >
      {split ? (
        // A tall next step scrolls on its own, so the tab under it keeps its room.
        <div className="col-start-2 row-start-1 flex max-h-96 min-w-0 flex-col gap-4 overflow-y-auto px-4 pt-4 pb-3">
          {heading}
        </div>
      ) : (
        heading
      )}
      {bar.length > 1 && (
        <TabBar
          barRef={barRef}
          className={split ? 'col-start-2 row-start-2 px-4' : undefined}
          visible={visible}
          overflow={bar.filter((tab) => !visible.includes(tab))}
          compact={compact}
          onValueChange={onValueChange}
        />
      )}
      {tabs.map((tab) => (
        <TabContent
          key={tab.value}
          tab={tab}
          ownColumn={split && tab.value === DETAIL_TAB}
          columns={split}
          keepMounted={tab.value === DETAIL_TAB || visited.includes(tab.value)}
        />
      ))}
      {related && (
        <div className="col-start-3 row-span-3 row-start-1 flex min-h-0 min-w-0 flex-col border-l">
          {related}
        </div>
      )}
    </Tabs>
  );
};
