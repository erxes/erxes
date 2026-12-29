import type { CatalogApp } from '@erxes/core-contract/mcpApps';
import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconCircleCheckFilled, IconLoader2 } from '@tabler/icons-react';
import type { UseQueryResult } from '@tanstack/react-query';
import { Button, type ButtonProps } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { ConnectorIcon } from '~/modules/assistant/ConnectorIcon';

export const AppTile = ({
  app,
  connected = false,
  connecting,
  onConnect,
  ...props
}: Pick<ButtonProps, 'variant' | 'tabIndex'> & {
  app: CatalogApp;
  connected?: boolean;
  /** The app being connected now; the others wait for it. */
  connecting: string | null;
  onConnect: (slug: string) => void;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  return (
    <Button
      className="h-12 w-full justify-start"
      disabled={connecting !== null}
      onClick={() => onConnect(app.slug)}
      {...props}
    >
      <ConnectorIcon iconUrl={app.iconUrl} name={app.name} size="md" />
      <span className="min-w-0 truncate">{app.name}</span>
      {connecting === app.slug && (
        <IconLoader2 aria-hidden className="ml-auto size-4 shrink-0 animate-spin" />
      )}
      {connected && (
        <span className="ml-auto shrink-0 text-(--success-text)">
          <IconCircleCheckFilled aria-hidden className="size-4" />
          <span className="sr-only">{t('connected', 'Connected')}</span>
        </span>
      )}
    </Button>
  );
};

/** Which apps have a tick, which one is being connected, and what picking one does. */
export interface AppPicking {
  connected: string[];
  connecting: string | null;
  onConnect: (slug: string) => void;
}

export const connectedSlugs = (servers: McpServer[]) =>
  servers.flatMap(({ apps }) => apps.map(({ slug }) => slug));

/** Apps on a page, as many a row as fit. */
export const AppTiles = ({ apps, connected, ...picking }: AppPicking & { apps: CatalogApp[] }) => (
  <div className="@container">
    <div className="grid grid-cols-2 gap-2.5 @lg:grid-cols-3 @2xl:grid-cols-4">
      {apps.map((app) => (
        <AppTile
          key={app.slug}
          app={app}
          variant="outline"
          connected={connected.includes(app.slug)}
          {...picking}
        />
      ))}
    </div>
  </div>
);

/** How many popular apps a page suggests. */
const SUGGESTED = 8;

/**
 * The first popular apps not connected yet. They come without the catalog, so they stay when it
 * fails, with its error and retry below.
 */
export const SuggestedTiles = ({
  popular,
  catalog,
  ...picking
}: AppPicking & { popular: CatalogApp[]; catalog: UseQueryResult }) => (
  <>
    <AppTiles
      apps={popular.filter(({ slug }) => !picking.connected.includes(slug)).slice(0, SUGGESTED)}
      {...picking}
    />
    {catalog.isError && <QueryState query={catalog}>{() => null}</QueryState>}
  </>
);
