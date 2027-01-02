import {
  IconAddressBook,
  IconApps,
  IconBuilding,
  IconChartBar,
  IconHistory,
  IconInbox,
  IconLayoutGrid,
  IconMessageChatbot,
  IconSparkles,
  IconUsers,
} from '@tabler/icons-react';
import type { TDashboardWidget } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { lazyNamed } from '~/lib/lazyNamed';
import { HomeAiTeam } from '../../components/HomeAiTeam';
import { HOME_NS } from '../../i18n';
import type { TDashboardWidgetDefinition } from '../types/dashboardTypes';
import { LEAD_REPORT_WIDGETS } from '~/modules/reports/leads/leadWidgets';

const HomeApps = lazyNamed(() => import('../../components/HomeApps'), 'HomeApps');

const HomeAssistantChat = lazyNamed(
  () => import('../../components/HomeAssistantChat'),
  'HomeAssistantChat',
);

const HomeNeedsYou = lazyNamed(() => import('../../components/HomeWorks'), 'HomeNeedsYou');

const HomeLatestWork = lazyNamed(() => import('../../components/HomeWorks'), 'HomeLatestWork');

const HomeContactsOverview = lazyNamed(
  () => import('../../components/HomeContactsOverview'),
  'HomeContactsOverview',
);

const HomeRecentCompanies = lazyNamed(
  () => import('../../components/HomeRecentCompanies'),
  'HomeRecentCompanies',
);

const HomeRecentCustomers = lazyNamed(
  () => import('../../components/HomeRecentCustomers'),
  'HomeRecentCustomers',
);

const HomeTeamMembers = lazyNamed(
  () => import('../../components/HomeTeamMembers'),
  'HomeTeamMembers',
);

const HomePluginsWidget = () => {
  const { t } = useTranslation('common', { keyPrefix: 'home' });

  return <HomeApps kind="plugin" title={t('installed-plugins')} emptyLabel={t('plugins-empty')} />;
};

const HomeCoreModulesWidget = () => {
  const { t } = useTranslation('common', { keyPrefix: 'home' });

  return <HomeApps kind="core" title={t('core-modules')} emptyLabel={t('core-modules-empty')} />;
};

// Every widget the home dashboard can place, in catalog order.
export const DASHBOARD_WIDGETS: TDashboardWidgetDefinition[] = [
  {
    type: 'home.assistant-chat',
    group: 'home',
    ns: HOME_NS,
    labelKey: 'rail.assistant',
    descriptionKey: 'widgets.assistant-chat-description',
    icon: IconMessageChatbot,
    permission: 'assistant.chat',
    singleton: true,
    defaultSize: { w: 7, h: 12 },
    minSize: { w: 5, h: 8 },
    Component: HomeAssistantChat,
  },
  {
    type: 'home.ai-team',
    group: 'home',
    preview: 'list',
    ns: HOME_NS,
    labelKey: 'rail.ai-team',
    descriptionKey: 'widgets.ai-team-description',
    icon: IconSparkles,
    singleton: true,
    defaultSize: { w: 5, h: 6 },
    minSize: { w: 4, h: 4 },
    Component: HomeAiTeam,
  },
  {
    type: 'home.needs-you',
    group: 'home',
    preview: 'list',
    ns: HOME_NS,
    labelKey: 'work.needs',
    descriptionKey: 'widgets.needs-you-description',
    icon: IconInbox,
    singleton: true,
    defaultSize: { w: 5, h: 6 },
    minSize: { w: 4, h: 4 },
    Component: HomeNeedsYou,
  },
  {
    type: 'home.latest-work',
    group: 'home',
    preview: 'list',
    ns: HOME_NS,
    labelKey: 'work.latest',
    descriptionKey: 'widgets.latest-work-description',
    icon: IconHistory,
    singleton: true,
    defaultSize: { w: 6, h: 6 },
    minSize: { w: 4, h: 4 },
    Component: HomeLatestWork,
  },
  {
    type: 'home.plugins',
    group: 'home',
    preview: 'kpi',
    ns: 'common',
    labelKey: 'home.widgets.plugins',
    descriptionKey: 'home.widgets.plugins-description',
    icon: IconApps,
    singleton: true,
    defaultSize: { w: 12, h: 7 },
    minSize: { w: 4, h: 4 },
    Component: HomePluginsWidget,
  },
  {
    type: 'home.core-modules',
    group: 'home',
    preview: 'kpi',
    ns: 'common',
    labelKey: 'home.widgets.core-modules',
    descriptionKey: 'home.widgets.core-modules-description',
    icon: IconLayoutGrid,
    singleton: true,
    defaultSize: { w: 12, h: 6 },
    minSize: { w: 4, h: 4 },
    Component: HomeCoreModulesWidget,
  },
  {
    type: 'home.team-members',
    group: 'home',
    preview: 'list',
    ns: HOME_NS,
    labelKey: 'widgets.team-members',
    descriptionKey: 'widgets.team-members-description',
    icon: IconUsers,
    singleton: true,
    defaultSize: { w: 6, h: 6 },
    minSize: { w: 3, h: 4 },
    Component: HomeTeamMembers,
  },
  {
    type: 'home.contacts-overview',
    group: 'contacts',
    preview: 'kpi',
    ns: HOME_NS,
    labelKey: 'widgets.contacts-overview',
    descriptionKey: 'widgets.contacts-overview-description',
    icon: IconChartBar,
    singleton: true,
    defaultSize: { w: 12, h: 3 },
    minSize: { w: 4, h: 3 },
    Component: HomeContactsOverview,
  },
  {
    type: 'home.recent-customers',
    group: 'contacts',
    preview: 'list',
    ns: HOME_NS,
    labelKey: 'widgets.recent-customers',
    descriptionKey: 'widgets.recent-customers-description',
    icon: IconAddressBook,
    singleton: true,
    defaultSize: { w: 6, h: 6 },
    minSize: { w: 3, h: 4 },
    Component: HomeRecentCustomers,
  },
  {
    type: 'home.recent-companies',
    group: 'contacts',
    preview: 'list',
    ns: HOME_NS,
    labelKey: 'widgets.recent-companies',
    descriptionKey: 'widgets.recent-companies-description',
    icon: IconBuilding,
    singleton: true,
    defaultSize: { w: 6, h: 6 },
    minSize: { w: 3, h: 4 },
    Component: HomeRecentCompanies,
  },
  // Reports tiles (the Reports app draws the same pieces full size).
  ...LEAD_REPORT_WIDGETS,
];

const PLUGIN_WIDGET_SIZE = { w: 6, h: 6 };

/** A plugin's `dashboardWidgets` entry as a catalog widget, grouped under the plugin. */
export const pluginDashboardWidget = (
  plugin: string,
  {
    name,
    title,
    description,
    icon,
    preview,
    size = PLUGIN_WIDGET_SIZE,
    component,
  }: TDashboardWidget,
): TDashboardWidgetDefinition => ({
  type: `${plugin}:${name}`,
  plugin,
  group: `plugin:${plugin}`,
  ns: plugin,
  labelKey: title,
  descriptionKey: description,
  icon,
  preview,
  singleton: true,
  defaultSize: size,
  minSize: { w: Math.min(size.w, 3), h: Math.min(size.h, 3) },
  Component: component,
});
