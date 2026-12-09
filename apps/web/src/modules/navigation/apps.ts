import {
  IconAddressBook,
  IconApps,
  IconBolt,
  IconBox,
  IconChartPie,
  IconPackage,
  IconSettings,
  IconSpeakerphone,
} from '@tabler/icons-react';
import { CORE_APP_PERMISSIONS, CoreAppPath } from '@erxes/core-contract/authAppearance';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { useCan } from '~/modules/auth/session';
import { pluginApps } from '~/modules/plugins/pluginConfig';
import { pluginName, usePluginText } from '~/modules/plugins/pluginText';
import { usePlugins } from '~/modules/plugins/usePlugins';
import { pluginReportsOf } from '~/modules/reports/pluginReports';

/** Something the top bar can open: a core app or a plugin. */
export interface NavApp {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  /** First path segment, without slashes. */
  path: string;
  kind: 'core' | 'plugin';
}

export const SETTINGS_APP: NavApp = {
  id: 'settings',
  label: 'Settings',
  icon: IconSettings,
  path: 'settings',
  kind: 'core',
};

const CORE_APP_LOOKS: Record<CoreAppPath, Pick<NavApp, 'label' | 'icon'>> = {
  contacts: { label: 'Contacts', icon: IconAddressBook },
  products: { label: 'Products', icon: IconPackage },
  automations: { label: 'Automations', icon: IconBolt },
  broadcasts: { label: 'Broadcasts', icon: IconSpeakerphone },
  reports: { label: 'Reports', icon: IconChartPie },
  objects: { label: 'Objects', icon: IconBox },
};

const CORE_APPS = CoreAppPath.options.map((path) => ({
  id: path,
  path,
  kind: 'core' as const,
  ...CORE_APP_LOOKS[path],
}));

/** A core app's name in the member's language; a plugin's comes from its own text (`usePluginText`). */
export const useCoreAppLabel = () => {
  const { t } = useTranslation('common', { keyPrefix: 'navigation' });

  return (app: NavApp) => t(`apps.${app.id}`, app.label);
};

/** Core apps and the plugins the member can use (settings has its own button). */
export const useNavApps = (): NavApp[] => {
  const { plugins } = usePlugins();
  const can = useCan();
  const coreLabel = useCoreAppLabel();
  const text = usePluginText();

  return [
    ...CORE_APPS.filter((app) => {
      const permission = CORE_APP_PERMISSIONS[app.path];
      const allowed = permission === null || can(permission);

      return app.path === 'reports' ? allowed || pluginReportsOf(plugins, can).length > 0 : allowed;
    }).map((app) => ({ ...app, label: coreLabel(app) })),
    ...plugins.flatMap(({ remote, config, extends: extended }) =>
      pluginApps(config).map((app): NavApp => ({
        id: app.name === config.name ? `plugin:${remote}` : `plugin:${remote}/${app.name}`,
        label:
          app.name === config.name
            ? pluginName(text, config.name)
            : text(config.name, capitalized(app.name)),
        icon: app.icon ?? IconApps,
        path: app.path.replace(/^\/+|\/+$/g, ''),
        // A part of core (erxes' enterprise edition) sits with core's apps; usePlugins puts a
        // plugin's own extension right after it.
        kind: extended === 'core' ? 'core' : 'plugin',
      })),
    ),
  ];
};

const capitalized = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export const appOfPath = (apps: NavApp[], pathname: string) =>
  apps.find((app) => pathname === `/${app.path}` || pathname.startsWith(`/${app.path}/`));
