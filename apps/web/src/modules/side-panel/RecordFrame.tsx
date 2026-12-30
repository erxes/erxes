import { IconId } from '@tabler/icons-react';
import { cn, ScrollArea, Skeleton, Spinner, usePanelExpanded } from 'erxes-ui';
import type { ElementType, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ContactDetailScroll } from './details/ContactDetailFields';
import { usePanelRecordType, usePanelTypeWords } from './panelRecordTypes';
import { usePinnedRelations } from './pinnedRelations';
import { RecordHeading } from './RecordHeading';
import { RecordPageHeader } from './RecordPageHeader';
import { RecordSidePanelHeader } from './RecordSidePanelHeader';
import { ACTIVITY_TAB, DETAIL_TAB, RecordSidePanelTabs } from './RecordSidePanelTabs';
import type { IRecordRelation, IRecordSidePanelTab } from './recordSidePanelTypes';
import { RecordTrail } from './RecordTrail';
import type { IRecordViewProps } from './recordView';
import { RelatedList } from './RelatedList';
import { type RecordColumns, useRecordColumns } from './useRecordColumns';
import { useSidePanel } from './useSidePanel';

type FrameBarProps = Omit<IRecordViewProps, 'record'> & {
  /** Its type's name shows in the panel's bar, beside `icon`. */
  contentType: string;
  icon: ElementType;
  /** Its page's way back to the list; the name is the heading's. */
  breadcrumb: ReactNode;
  actions?: ReactNode;
};

/** The top bar: in the panel, the records behind and what this one is; on a page, its list. */
const FrameBar = ({ contentType, icon, breadcrumb, actions, onBack, onClose }: FrameBarProps) => {
  const expanded = usePanelExpanded();
  const { type } = usePanelRecordType(contentType);
  const { title } = usePanelTypeWords(type);

  if (expanded) return <RecordPageHeader breadcrumb={breadcrumb} actions={actions} />;

  return (
    <RecordSidePanelHeader
      title={<RecordTrail icon={icon} label={title} />}
      heading={false}
      actions={actions}
      onBack={onBack}
      onClose={onClose}
    />
  );
};

/**
 * The record's tabs with the relation lists the member keeps as tabs, and the one open now, put
 * before Activity.
 */
const withRelations = (tabs: IRecordSidePanelTab[], relations: IRecordRelation[]) => {
  const at = tabs.findIndex((tab) => tab.value === ACTIVITY_TAB);

  return at === -1 ? [...tabs, ...relations] : tabs.toSpliced(at, 0, ...relations);
};

const NO_TABS: IRecordSidePanelTab[] = [];
const NO_RELATIONS: IRecordRelation[] = [];

/** Fewer lists than this are plain tabs; from here on Related gathers them, so the tabs stay few. */
const RELATED_FROM = 3;

/** The key figures and the next step: over the fields, or beside them on a page with columns. */
const Lead = ({ columns, children }: { columns: RecordColumns; children: ReactNode }) => (
  <div className={cn('flex flex-col gap-3 empty:hidden', columns === 1 && 'px-4 pt-4')}>
    {children}
  </div>
);

/** What the frame shows the relations as: a column of their own when there is room for it. */
const relatedColumn = (columns: RecordColumns, relations: IRecordRelation[], list: ReactNode) =>
  columns === 3 && relations.length > 0 ? (
    <ScrollArea className="min-h-0 flex-1" fitWidth>
      {list}
    </ScrollArea>
  ) : null;

/**
 * Every record's layout, core's and plugins', in the side panel and on its own page.
 * In the panel: a bar with the way back, the heading, then the tabs, Detail first: what to do
 * now, its fields, and Related at the end when it has several lists of other records. A page has
 * the room for columns: Detail, then the heading over the other tabs, then Related beside them.
 */
export const RecordFrame = ({
  avatar,
  title,
  subtitle,
  summary,
  detail,
  tabs = NO_TABS,
  relations = NO_RELATIONS,
  pageTab,
  ...bar
}: FrameBarProps & {
  avatar?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** The key figures and the next step. */
  summary?: ReactNode;
  detail: ReactNode;
  /** The tabs beside Detail, which the frame adds. */
  tabs?: IRecordSidePanelTab[];
  relations?: IRecordRelation[];
  /** The tab its page opens on beside Detail; Activity unless it is one of `tabs`. */
  pageTab?: string;
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const expanded = usePanelExpanded();
  const { tab: selected, setTab } = useSidePanel();
  const { isPinned } = usePinnedRelations();
  const { ref, columns } = useRecordColumns(expanded && tabs.length > 0);

  const gathered = relations.length < RELATED_FROM ? NO_RELATIONS : relations;

  const open = relations.filter(
    ({ value }) => gathered.length === 0 || isPinned(value) || value === selected,
  );

  const others = withRelations(tabs, open);
  const tab = others.some(({ value }) => value === selected) ? selected : DETAIL_TAB;
  const related = <RelatedList relations={gathered} onOpen={setTab} />;

  const lead = summary && <Lead columns={columns}>{summary}</Lead>;

  return (
    <>
      <FrameBar {...bar} />
      <RecordSidePanelTabs
        ref={ref}
        columns={columns}
        heading={
          <>
            <RecordHeading
              avatar={avatar}
              title={title}
              subtitle={subtitle}
              className={columns === 1 ? 'px-4 pt-3 pb-2' : undefined}
            />
            {columns > 1 && lead}
          </>
        }
        tabs={[
          {
            value: DETAIL_TAB,
            label: t('detail', 'Detail'),
            icon: IconId,
            content: (
              <ContactDetailScroll fill>
                {columns === 1 && lead}
                {detail}
                {columns < 3 && related}
              </ContactDetailScroll>
            ),
          },
          ...others,
        ]}
        related={relatedColumn(columns, gathered, related)}
        value={tab}
        onValueChange={setTab}
        pageTab={tabs.some(({ value }) => value === pageTab) ? pageTab : ACTIVITY_TAB}
      />
    </>
  );
};

/** The frame of a record that still loads. */
export const RecordFrameLoading = ({
  round = false,
  ...bar
}: FrameBarProps & {
  /** A person's picture. */
  round?: boolean;
}) => (
  <>
    <FrameBar {...bar} />
    <RecordHeading
      avatar={<Skeleton radius={round ? 'circle' : 'sm'} className="size-9" />}
      title={<Skeleton className="h-5 w-40" />}
      className="px-4 pt-3 pb-2"
    />
    <Spinner area="lg" />
  </>
);
