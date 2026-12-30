import { IconId } from '@tabler/icons-react';
import { cn, Skeleton, Spinner, usePanelExpanded } from 'erxes-ui';
import type { ElementType, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ContactDetailScroll } from './details/ContactDetailFields';
import { usePanelRecordType, usePanelTypeWords } from './panelRecordTypes';
import { RecordHeading } from './RecordHeading';
import { RecordPageHeader } from './RecordPageHeader';
import { RecordSidePanelHeader } from './RecordSidePanelHeader';
import { ACTIVITY_TAB, DETAIL_TAB, RecordSidePanelTabs } from './RecordSidePanelTabs';
import type { IRecordSidePanelTab } from './recordSidePanelTypes';
import { RecordTrail } from './RecordTrail';
import type { IRecordViewProps } from './recordView';
import { useMovable } from './useMovable';
import { useRecordSplit } from './useRecordSplit';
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

const NO_TABS: IRecordSidePanelTab[] = [];

/** The key figures and the next step: over the fields, or beside them on a page with columns. */
const Lead = ({ split, children }: { split: boolean; children: ReactNode }) => (
  <div className={cn('flex min-w-0 flex-col gap-3 empty:hidden', !split && 'px-4 pt-4')}>
    {children}
  </div>
);

/**
 * Every record's layout, core's and plugins', in the side panel and on its own page.
 * In the panel: a bar with the way back, the heading, then the tabs, Detail first: what to do
 * now, then its fields. Lists of other records are tabs too, after the record's own. A page has
 * the room for two columns: Detail, and the heading over the other tabs beside it.
 */
export const RecordFrame = ({
  avatar,
  title,
  subtitle,
  summary,
  detail,
  tabs = NO_TABS,
  relations = NO_TABS,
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
  /** Lists of other records, last, so a narrow row puts them behind "+N More" first. */
  relations?: IRecordSidePanelTab[];
  /** The tab its page opens on beside Detail; Activity unless it is one of `tabs`. */
  pageTab?: string;
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const expanded = usePanelExpanded();
  const { tab: selected, setTab } = useSidePanel();
  const { ref, split } = useRecordSplit(expanded && tabs.length + relations.length > 0);
  const others = [...tabs, ...relations];
  const tab = others.some(({ value }) => value === selected) ? selected : DETAIL_TAB;
  const lead = useMovable(summary && <Lead split={split}>{summary}</Lead>);

  return (
    <>
      <FrameBar {...bar} />
      {lead.content}
      <RecordSidePanelTabs
        ref={ref}
        split={split}
        heading={
          <>
            <RecordHeading
              avatar={avatar}
              title={title}
              subtitle={subtitle}
              className={split ? undefined : 'px-4 pt-3 pb-2'}
            />
            {split && lead.place}
          </>
        }
        tabs={[
          {
            value: DETAIL_TAB,
            label: t('detail', 'Detail'),
            icon: IconId,
            content: (
              <ContactDetailScroll fill>
                {!split && lead.place}
                {detail}
              </ContactDetailScroll>
            ),
          },
          ...others,
        ]}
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
