import { type ComponentType, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { getContactListPath } from '~/modules/contacts/utils/contactDetailPath';
import { usePluginText } from '~/modules/plugins/pluginText';
import { findPluginRecordType, usePluginRecordType } from '~/modules/plugins/usePluginRecordType';
import { usePlugins } from '~/modules/plugins/usePlugins';
import { i18n } from '~/i18n';
import { paths } from '~/lib/paths';
import { lazyPanelView } from './lazyPanelView';
import type { IRecordViewProps } from './recordView';
import { NEW_RECORD_ID, type TRelationEntity } from './sidePanelPaths';

// Each loads the first time a record of its type opens, so the shell carries none of them.
const SidePanelSavedRecord = lazyPanelView(
  async () => (await import('./SidePanelSavedRecord')).SidePanelSavedRecord,
);

const CustomerPanelNew = lazyPanelView(
  async () => (await import('./details/CustomerPanelNew')).CustomerPanelNew,
);

const CompanyPanelNew = lazyPanelView(
  async () => (await import('./details/CompanyPanelNew')).CompanyPanelNew,
);

const ProductPanel = lazyPanelView(
  async () => (await import('~/modules/products/panel/ProductPanel')).ProductPanel,
);

const ProductPanelNew = lazyPanelView(
  async () => (await import('~/modules/products/panel/ProductPanelNew')).ProductPanelNew,
);

// A member opens from any page: the settings pages' words load beside its code.
const MemberDetail = lazyPanelView(async () => {
  const [detail] = await Promise.all([
    import('~/modules/settings/team-members/details/MemberDetail'),
    i18n.loadNamespaces('settings'),
  ]);

  return detail.MemberDetail;
});

const ConnectionPanel = lazyPanelView(async () => {
  const [panel] = await Promise.all([
    import('~/modules/settings/vault/ConnectionPanel'),
    i18n.loadNamespaces('settings'),
  ]);

  return panel.ConnectionPanel;
});

const ConnectionPanelNew = lazyPanelView(async () => {
  const [panel] = await Promise.all([
    import('~/modules/settings/vault/ConnectionPanelNew'),
    i18n.loadNamespaces('settings'),
  ]);

  return panel.ConnectionPanelNew;
});

const PluginRecordView = lazyPanelView(
  async () => (await import('~/modules/plugins/PluginRecordView')).PluginRecordView,
);

const PluginRecordNew = lazyPanelView(
  async () => (await import('~/modules/plugins/PluginRecordView')).PluginRecordNew,
);

interface IPanelRecordType {
  /** What one is called, in English, for its draft's title: "New customer". */
  label: string;
  /** A draft's whole title, when it isn't "New <label>"; in the same words as `label`. */
  newTitle?: string;
  /** The plugin whose words `label` is (its i18n namespace); none: core's. */
  plugin?: string;
  /** A saved record: its header and tabs. */
  View: ComponentType<IRecordViewProps>;
  /** A record not created yet; once saved, the record takes its place. None: no drafts. */
  New?: ComponentType<{ contentType: string }>;
  /** The list a record's own page goes back to; `pathname` is the page open now. */
  listPath: (pathname: string) => string;
  /** A plugin record's own page; core's are `<listPath>/<id>`. */
  pagePath?: (contentId: string) => string;
}

/** Core's records the side panel shows. Each expands to its own page, `<listPath>/<id>` or `pagePath`. */
const PANEL_RECORD_TYPES = {
  'core:customer': {
    label: 'Customer',
    View: SidePanelSavedRecord,
    New: CustomerPanelNew,
    listPath: (pathname) => getContactListPath('core:customer', pathname),
  },
  'core:company': {
    label: 'Company',
    View: SidePanelSavedRecord,
    New: CompanyPanelNew,
    listPath: (pathname) => getContactListPath('core:company', pathname),
  },
  'core:product': {
    label: 'Product',
    View: ProductPanel,
    New: ProductPanelNew,
    listPath: () => paths.products.list,
  },
  // A team member: their detail, links and what they did. Invited, not drafted.
  'core:user': {
    label: 'Team member',
    View: MemberDetail,
    listPath: () => paths.settings.teamMembers,
    pagePath: paths.settings.teamMember,
  },
  'core:connection': {
    label: 'Connection',
    View: ConnectionPanel,
    New: ConnectionPanelNew,
    listPath: () => paths.settings.integrations,
    pagePath: paths.settings.integrationConnection,
  },
} satisfies Record<string, IPanelRecordType>;

export type TPanelContentType = keyof typeof PANEL_RECORD_TYPES;

const isPanelContentType = (contentType: string): contentType is TPanelContentType =>
  Object.hasOwn(PANEL_RECORD_TYPES, contentType);

/**
 * How the panel shows records of `contentType`: core's, or one an installed plugin the member
 * may use registers (`recordTypes` in its `CONFIG`). `loading` while plugins still load, so a
 * plugin record's link doesn't read as broken on a reload.
 */
export const usePanelRecordType = (
  contentType: string,
): { type: IPanelRecordType | undefined; loading: boolean } => {
  const { entry, loading } = usePluginRecordType(contentType);

  if (isPanelContentType(contentType)) {
    return { type: PANEL_RECORD_TYPES[contentType], loading: false };
  }

  return { type: entry && pluginPanelType(entry), loading: entry ? false : loading };
};

const pluginPanelType = (
  entry: NonNullable<ReturnType<typeof findPluginRecordType>>,
): IPanelRecordType => ({
  label: entry.type.title,
  newTitle: entry.type.newTitle,
  plugin: entry.plugin,
  View: PluginRecordView,
  New: entry.type.New ? PluginRecordNew : undefined,
  // A plugin's own page goes back to the plugin's first page.
  listPath: () => entry.base,
  pagePath: entry.type.detailPath,
});

/** A record type's name and its draft's title ("New customer"), in the member's language. */
export const usePanelTypeWords = (type: IPanelRecordType | undefined) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const text = usePluginText();

  if (!type) return { title: '', newTitle: '' };

  const { plugin } = type;

  const words = (value: string) =>
    plugin ? text(plugin, value) : t(`record-types.${value}`, value);

  const title = words(type.label);

  return {
    title,
    newTitle: type.newTitle
      ? words(type.newTitle)
      : t('new-record', 'New {{type}}', { type: title.toLowerCase() }),
  };
};

/** The own page of a record of any type: where its name links, and from one's page to another's. */
export const useRecordPagePathOf = () => {
  const { plugins } = usePlugins();

  return useCallback(
    (record: TRelationEntity, pathname: string) => {
      const entry = findPluginRecordType(plugins, record.contentType);

      const type = isPanelContentType(record.contentType)
        ? PANEL_RECORD_TYPES[record.contentType]
        : entry && pluginPanelType(entry);

      return recordPagePath(type, record, pathname);
    },
    [plugins],
  );
};

/** A name's address for erxes-ui's links, read when it draws: it changes only with the plugins. */
export const useRecordHref = () => {
  const pagePathOf = useRecordPagePathOf();

  return useCallback(
    (record: TRelationEntity) => pagePathOf(record, window.location.pathname) ?? undefined,
    [pagePathOf],
  );
};

/** A saved record's own page, where the panel's expand button leads. */
export const recordPagePath = (
  type: IPanelRecordType | undefined,
  { contentId }: TRelationEntity,
  pathname: string,
) => {
  if (!type || contentId === NEW_RECORD_ID) return null;

  if (type.pagePath) return type.pagePath(contentId);

  return `${type.listPath(pathname)}/${encodeURIComponent(contentId)}`;
};
