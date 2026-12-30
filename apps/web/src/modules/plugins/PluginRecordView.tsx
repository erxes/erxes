import { IconHierarchy2, IconHistory } from '@tabler/icons-react';
import { skipToken, useQuery } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Spinner,
  type TPanelRecordType,
  type TRecordSlotProps,
  type TRecordTab,
  usePanelExpanded,
} from 'erxes-ui';
import { type ComponentType, type ElementType, type ReactNode, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { lazyNamed } from '~/lib/lazyNamed';
import { SharedTimeline } from '~/modules/activity/SharedTimeline';
import { useDataValuesTab } from '~/modules/dataExtensions/values/useDataValuesTab';
import { ContactDetailScroll } from '~/modules/side-panel/details/ContactDetailFields';
import { RecordFrame } from '~/modules/side-panel/RecordFrame';
import { ACTIVITY_TAB } from '~/modules/side-panel/RecordSidePanelTabs';
import type { IRecordSidePanelTab } from '~/modules/side-panel/recordSidePanelTypes';
import type { IRecordViewProps } from '~/modules/side-panel/recordView';
import { useCreatedPanelRecord } from '~/modules/side-panel/useCreatedPanelRecord';
import { useSidePanel, useSidePanelDraft } from '~/modules/side-panel/useSidePanel';
import { PluginBoundary } from './PluginBoundary';
import { dataFieldsOf } from './pluginDataFields';
import { PluginRecordFields } from './PluginRecordFields';
import { EveryRecordSections } from './PluginRecordSections';
import { usePluginRelations } from './PluginRelations';
import { pluginName, usePluginText } from './pluginText';
import { usePluginRecordType } from './usePluginRecordType';

const AgentWork = lazyNamed(() => import('~/modules/assistant/works/AgentWork'), 'AgentWork');

const FIELDS_TAB = 'fields';

/** One of the plugin's slots, kept apart if it crashes; the rest of the record stays. */
const Slot = ({
  plugin,
  component: Component,
  record,
  loading = <Spinner size="sm" />,
}: {
  plugin: string;
  component: ComponentType<TRecordSlotProps>;
  record: TRecordSlotProps;
  loading?: ReactNode;
}) => (
  <PluginBoundary name={plugin} compact resetKey={record.contentId}>
    <Suspense fallback={loading}>
      <Component contentType={record.contentType} contentId={record.contentId} />
    </Suspense>
  </PluginBoundary>
);

/** The record's customers and companies, for its relations; none when the type gives none. */
const useRecordContacts = (type: TPanelRecordType, contentId: string) => {
  const query = useQuery(
    type.contacts
      ? type.contacts(contentId)
      : { queryKey: ['plugin-record-contacts', type.contentType, contentId], queryFn: skipToken },
  );

  return type.contacts ? query.data : undefined;
};

/**
 * The type's own tabs, Fields (editable when it has `dataFields`, else read only), then Activity.
 * A type's tab `after: 'activity'` goes last.
 */
const useRecordTabs = (
  plugin: string,
  type: TPanelRecordType,
  record: TRecordSlotProps,
): IRecordSidePanelTab[] => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const expanded = usePanelExpanded();
  const dataTabs = useDataValuesTab(record.contentType, record.contentId);
  const text = usePluginText();
  const own = type.tabs?.filter((tab) => (expanded ? !tab.panelOnly : !tab.expandedOnly)) ?? [];
  const dataFields = dataFieldsOf(plugin, type);

  const ownTab = (tab: TRecordTab): IRecordSidePanelTab => ({
    value: tab.value,
    label: text(plugin, tab.label),
    icon: tab.icon,
    content: (
      <ContactDetailScroll>
        <Slot plugin={plugin} component={tab.component} record={record} />
      </ContactDetailScroll>
    ),
  });

  return [
    ...own.filter((tab) => tab.after !== 'activity').map(ownTab),
    ...(dataFields
      ? [
          {
            value: FIELDS_TAB,
            label: t('fields', 'Fields'),
            icon: IconHierarchy2,
            content: <PluginRecordFields type={dataFields} contentId={record.contentId} />,
          },
        ]
      : dataTabs),
    ...(type.activity
      ? [
          {
            value: ACTIVITY_TAB,
            label: t('activity', 'Activity'),
            icon: IconHistory,
            content: <SharedTimeline type={type.activity} id={record.contentId} />,
          },
        ]
      : []),
    ...own.filter((tab) => tab.after === 'activity').map(ownTab),
  ];
};

/** A record type's list: its own page's address without the record, else the plugin's first page. */
const listPathOf = (type: TPanelRecordType, contentId: string, base: string) => {
  const page = type.detailPath(contentId);
  const suffix = `/${encodeURIComponent(contentId)}`;

  return page.endsWith(suffix) ? page.slice(0, -suffix.length) || base : base;
};

/** A loaded plugin record: core's frame around the plugin's slots. */
const PluginRecordPanel = ({
  plugin,
  base,
  icon,
  type,
  record,
  ...navigation
}: IRecordViewProps & {
  plugin: string;
  base: string;
  icon?: ElementType;
  type: TPanelRecordType;
}) => {
  const text = usePluginText();
  const tabs = useRecordTabs(plugin, type, record);
  const contacts = useRecordContacts(type, record.contentId);
  const relations = usePluginRelations({ ...record, contacts });

  /** A slot the type may leave out; it takes no room until it has something. */
  const optional = (component?: ComponentType<TRecordSlotProps>) =>
    component && <Slot plugin={plugin} component={component} record={record} loading={null} />;

  return (
    <RecordFrame
      {...navigation}
      contentType={record.contentType}
      icon={type.icon}
      breadcrumb={
        <AppBreadcrumb
          items={[
            { label: pluginName(text, plugin), to: base, icon },
            {
              label: text(plugin, type.title),
              to: listPathOf(type, record.contentId, base),
              icon: type.icon,
            },
          ]}
        />
      }
      title={<Slot plugin={plugin} component={type.Title} record={record} />}
      subtitle={optional(type.Subtitle)}
      actions={optional(type.Actions)}
      summary={optional(type.Summary)}
      detail={
        <>
          {type.activity && (
            <div className="px-4">
              <Suspense fallback={null}>
                <AgentWork type={type.activity} id={record.contentId} />
              </Suspense>
            </div>
          )}
          <Slot plugin={plugin} component={type.Detail} record={record} />
          <EveryRecordSections contentType={record.contentType} contentId={record.contentId} />
        </>
      }
      tabs={tabs}
      relations={relations}
      pageTab={type.pageTab}
    />
  );
};

/**
 * A plugin's saved record in core's side panel, or on its own page. Core draws the frame; the
 * plugin's `Title`, `Subtitle`, `Summary`, `Actions`, `Detail` and tabs fill it, each kept apart
 * if it crashes.
 */
export const PluginRecordView = (props: IRecordViewProps) => {
  const { entry } = usePluginRecordType(props.record.contentType);

  if (!entry) return null;

  return (
    <PluginRecordPanel
      {...props}
      plugin={entry.plugin}
      base={entry.base}
      icon={entry.icon}
      type={entry.type}
    />
  );
};

/** A plugin record's draft under core's "New …" header: Save puts the record in its place. */
export const PluginRecordNew = ({ contentType }: { contentType: string }) => {
  const { entry } = usePluginRecordType(contentType);
  const defaults = useSidePanelDraft(contentType);
  const onCreated = useCreatedPanelRecord(contentType);
  const { back, canGoBack, close } = useSidePanel();
  const New = entry?.type.New;

  if (!entry || !New) return null;

  return (
    <PluginBoundary name={entry.plugin} resetKey={contentType}>
      <Suspense fallback={<Spinner area="lg" />}>
        <New
          defaults={defaults}
          onCreated={onCreated}
          onCancel={() => (canGoBack ? back() : close())}
        />
      </Suspense>
    </PluginBoundary>
  );
};
