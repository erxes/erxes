import { Spinner, type TRecordContacts, type TRelationTab, type TRelationTabProps } from 'erxes-ui';
import { Suspense } from 'react';
import { ContactDetailScroll } from '~/modules/side-panel/details/ContactDetailFields';
import type { IRecordRelation } from '~/modules/side-panel/recordSidePanelTypes';
import { useRelationTabOrder } from '~/modules/side-panel/relationTabOrder';
import { PluginBoundary } from './PluginBoundary';
import { usePluginText } from './pluginText';
import { usePlugins } from './usePlugins';

/** Where a relation tab shows when it names no hosts: a customer's and a company's panels. */
const CONTACT_TYPES = ['core:customer', 'core:company'];

/**
 * Whether a plugin's relation tab shows on a record of `contentType`: the record types its
 * `hosts` names (`core:customer` alone, `tasks:task`), else customers and companies. Another
 * plugin's record shows it only when named, so an order doesn't list its customer's deals
 * unless the plugin asks for that.
 */
const showsOn = (tab: TRelationTab, contentType: string) =>
  (tab.hosts ?? CONTACT_TYPES).includes(contentType);

/** One plugin's whole list, kept apart if it crashes. */
const RelationContent = ({
  plugin,
  tab: { component: Content },
  host,
}: {
  plugin: string;
  tab: TRelationTab;
  host: TRelationTabProps;
}) => (
  <ContactDetailScroll>
    <PluginBoundary name={plugin} compact resetKey={host.contentId}>
      <Suspense fallback={<Spinner area="lg" />}>
        <Content {...host} />
      </Suspense>
    </PluginBoundary>
  </ContactDetailScroll>
);

/**
 * The lists installed plugins the member may use have for a record (`relationTabs` in their
 * `CONFIG`): a customer's deals, a task's deals. None until the record's contacts are known.
 */
export const usePluginRelations = ({
  contentType,
  contentId,
  contacts,
}: {
  contentType: string;
  contentId: string;
  contacts: TRecordContacts | undefined;
}): IRecordRelation[] => {
  const order = useRelationTabOrder();
  const shown = usePluginTabsOn(contentType);

  if (!contacts) return [];

  const host: TRelationTabProps = {
    contentType,
    contentId,
    customerIds: contacts.customerIds,
    companyIds: contacts.companyIds,
  };

  const relations = shown.map(({ value, label, plugin, tab }): IRecordRelation => {
    const { related, draft } = tab;

    return {
      value,
      label,
      icon: tab.icon,
      sortable: true,
      content: <RelationContent plugin={plugin} tab={tab} host={host} />,
      related: related && (() => related(host)),
      draft: draft && (() => draft(host)),
    };
  });

  return order.sort(relations, (relation) => relation.value);
};

export const usePluginTabsOn = (contentType: string) => {
  const { plugins } = usePlugins();
  const text = usePluginText();

  return plugins.flatMap(({ remote, config }) =>
    config.relationTabs
      .filter((tab) => showsOn(tab, contentType))
      .map((tab) => ({
        value: `${remote}:${tab.name}`,
        label: text(config.name, tab.title),
        plugin: config.name,
        tab,
      })),
  );
};
