import { paths } from '~/lib/paths';
import { IconApps } from '@tabler/icons-react';
import type { ComponentType, MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { type NavApp, useNavApps } from '~/modules/navigation/apps';
import { useAppTabs } from '~/modules/navigation/useAppTabs';
import { pluginApps } from '~/modules/plugins/pluginConfig';
import { usePluginSettingsLinks } from '~/modules/plugins/pluginSettingsLinks';
import { pluginName, usePluginText } from '~/modules/plugins/pluginText';
import { usePlugins } from '~/modules/plugins/usePlugins';
import { usePlan } from '~/modules/saas/usePlan';
import { DashboardWidgetCard, DashboardWidgetEmptyState } from './DashboardWidgetCard';

// A plain click resumes where the user left the app (as its top bar tab does);
// modified clicks keep the link's own behaviour (new tab, …).
const isPlainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

const TILE =
  'flex min-w-0 items-center gap-3 rounded-lg border border-transparent p-3 text-sm font-medium';

interface Tile {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  to?: string;
  kind: NavApp['kind'];
  app?: NavApp;
}

const usePagelessPluginTiles = (): Tile[] => {
  const { plugins } = usePlugins();
  const text = usePluginText();
  const settingsLinks = usePluginSettingsLinks();
  const pluginsPage = usePlan().data?.pluginsManaged ? undefined : paths.settings.plugins;

  return plugins
    .filter(
      ({ config, extends: extended }) =>
        (extended === undefined || extended === 'core') && pluginApps(config).length === 0,
    )
    .map(({ remote, config, extends: extended }) => ({
      id: `plugin:${remote}`,
      label: pluginName(text, config.name),
      icon: config.icon ?? IconApps,
      to: settingsLinks.find((link) => link.remote === remote)?.to ?? pluginsPage,
      kind: extended === 'core' ? 'core' : 'plugin',
    }));
};

/** A grid of apps of one kind; each opens where the user last left it. */
export const HomeApps = ({
  emptyLabel,
  kind,
  title,
}: Readonly<{
  emptyLabel: string;
  kind: NavApp['kind'];
  title: string;
}>) => {
  const allApps = useNavApps();
  const { open } = useAppTabs(allApps);
  const pageless = usePagelessPluginTiles();

  const tiles: Tile[] = [
    ...allApps.map((app) => ({ ...app, to: paths.app(app.path), app })),
    ...pageless,
  ].filter((tile) => tile.kind === kind);

  return (
    <DashboardWidgetCard title={title}>
      {tiles.length === 0 ? (
        <DashboardWidgetEmptyState>{emptyLabel}</DashboardWidgetEmptyState>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {tiles.map(({ id, label, icon: Icon, to, app }) => {
            const content = (
              <>
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary-text">
                  <Icon className="size-5" />
                </span>
                <span className="truncate">{label}</span>
              </>
            );

            return to ? (
              <Link
                key={id}
                className={`${TILE} transition-colors hover:border-border hover:bg-accent/60`}
                to={to}
                onClick={(event) => {
                  if (app && isPlainClick(event)) {
                    event.preventDefault();
                    open(app);
                  }
                }}
              >
                {content}
              </Link>
            ) : (
              <div key={id} className={TILE}>
                {content}
              </div>
            );
          })}
        </div>
      )}
    </DashboardWidgetCard>
  );
};
