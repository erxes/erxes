import { IconChevronDown } from '@tabler/icons-react';
import { Button, cn, DropdownMenu, Tabs } from 'erxes-ui';
import { type ReactNode, type Ref, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PanelTabList } from './PanelTabList';
import type { IRecordSidePanelTab } from './recordSidePanelTypes';
import { leadWith } from './tabOrder';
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
  inBar,
  keepMounted,
}: {
  tab: IRecordSidePanelTab;
  ownColumn: boolean;
  columns: boolean;
  /** A tab in the row names it; without one it names itself. */
  inBar: boolean;
  keepMounted: boolean;
}) => (
  <Tabs.Content
    value={tab.value}
    keepMounted={keepMounted}
    // Detail's column shows beside the selected tab, so it is never hidden.
    hidden={ownColumn ? false : undefined}
    inert={ownColumn ? false : undefined}
    aria-label={inBar ? undefined : tab.label}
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
    {/* In every layout, so a page made narrower keeps what was typed in Detail. */}
    <div className={cn('flex min-h-0 flex-1 flex-col', ownColumn && 'border-r')}>{tab.content}</div>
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
 * the tab row; `split` gives Detail a column of its own. Visited tabs stay mounted, so an
 * editor keeps what it holds.
 */
export const RecordSidePanelTabs = ({
  ref,
  split,
  heading,
  tabs,
  value,
  onValueChange,
  pageTab,
}: {
  ref: Ref<HTMLDivElement>;
  split: boolean;
  heading: ReactNode;
  tabs: IRecordSidePanelTab[];
  value: string;
  onValueChange: (value: string) => void;
  pageTab?: string;
}) => {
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
  // Detail alone needs no row; beside Detail's column even one tab says what it holds.
  const showsBar = split ? bar.length > 0 : bar.length > 1;

  return (
    <Tabs
      ref={ref}
      value={selected}
      onValueChange={onValueChange}
      className={cn(
        'min-h-0 min-w-0 flex-1',
        split ? 'grid grid-cols-record grid-rows-record' : 'flex flex-col',
      )}
    >
      {/* One element in both layouts, so a name being typed outlives the change. Past 60% of the page
          a tall next step scrolls on its own, so the tab under it keeps its room. */}
      <div
        className={
          split
            ? 'col-start-2 row-start-1 flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto px-4 pt-4 pb-3'
            : 'contents'
        }
      >
        {heading}
      </div>
      {showsBar && (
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
          inBar={showsBar && bar.includes(tab)}
          keepMounted={tab.value === DETAIL_TAB || visited.includes(tab.value)}
        />
      ))}
    </Tabs>
  );
};
