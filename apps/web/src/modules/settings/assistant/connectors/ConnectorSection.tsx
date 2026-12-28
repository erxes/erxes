import type { IntegrationScope } from '@erxes/core-contract';
import type { CatalogApp } from '@erxes/core-contract/mcpApps';
import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconLayoutGrid, IconPlus } from '@tabler/icons-react';
import { Badge, Button, useFormat } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppDirectory } from './AppDirectory';
import { AppTile } from './AppTile';
import { ConnectedApps } from './ConnectedApps';
import { ConnectorRow } from './ConnectorRow';
import { AddConnectorSheet, EditConnectorSheet } from './ConnectorSheet';
import { appServers, isUnfinished, useAppCatalog, useConnectApp } from './useConnectors';

const TILES = 8;

/** The apps a company shares, ahead of the ones a person keeps for themselves. */
const COMPANY_APPS = ['slack', 'stripe', 'notion', 'linear', 'hubspot', 'google-drive', 'github'];

const isCompany = ({ slug }: CatalogApp) => COMPANY_APPS.includes(slug);

const offered = (popular: CatalogApp[], scope: IntegrationScope, connected: string[]) => {
  const ordered =
    scope === 'org'
      ? [...popular.filter(isCompany), ...popular.filter((app) => !isCompany(app))]
      : popular;

  return ordered.filter(({ slug }) => !connected.includes(slug)).slice(0, TILES);
};

const AppPicker = ({
  scope,
  popular,
  connected,
  connect,
}: {
  scope: IntegrationScope;
  popular: CatalogApp[];
  connected: string[];
  connect: ReturnType<typeof useConnectApp>;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { number } = useFormat();
  const catalog = useAppCatalog();
  const [browsing, setBrowsing] = useState(false);
  const start = (app: string) => connect.mutate({ app });

  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {offered(popular, scope, connected).map((app) => (
          <AppTile
            key={app.slug}
            app={app}
            variant="outline"
            disabled={connect.isPending}
            onClick={() => start(app.slug)}
          />
        ))}
      </div>
      <Button variant="secondary" size="lg" className="w-full" onClick={() => setBrowsing(true)}>
        <IconLayoutGrid />
        {t('browse', 'Browse all apps')}
        {catalog.data && <Badge variant="muted">{number(catalog.data.data.length)}</Badge>}
      </Button>
      {browsing && (
        <AppDirectory
          scope={scope}
          popular={popular}
          connected={connected}
          connecting={connect.isPending}
          onConnect={start}
          onClose={() => setBrowsing(false)}
        />
      )}
    </>
  );
};

const SectionHeader = ({
  id,
  shared,
  onAdd,
}: {
  id: string;
  shared: boolean;
  /** Left out for a member who can't share with the organisation. */
  onAdd?: () => void;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <h2 id={id} className="text-sm font-medium">
          {shared ? t('shared', 'Organization') : t('yours', 'Yours')}
        </h2>
        <p className="text-xs text-muted-foreground">
          {shared
            ? t('shared-help', 'Every member’s assistant uses these, and AI employees you choose.')
            : t('yours-help', 'Only your assistant uses these.')}
        </p>
        {shared && onAdd && (
          <p className="text-xs text-muted-foreground">
            {t(
              'org-account',
              'They act through the account you sign in with: use a company account and pick your organization, not Personal.',
            )}
          </p>
        )}
      </div>
      {onAdd && (
        <Button variant="outline" onClick={onAdd}>
          <IconPlus />
          {t('custom', 'Custom MCP')}
        </Button>
      )}
    </div>
  );
};

/** What one side's assistant uses: the member's own apps and servers, or the organisation's. */
export const ConnectorSection = ({
  scope,
  servers,
  appsUrl,
  popular,
  addable,
}: {
  scope: IntegrationScope;
  servers: McpServer[];
  appsUrl: string;
  popular: CatalogApp[];
  addable: boolean;
}) => {
  const id = useId();
  const connect = useConnectApp(scope);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<McpServer | null>(null);
  const rows = servers.filter((server) => server.scope === scope);
  const carriers = appServers(rows, appsUrl);
  const custom = rows.filter((server) => !carriers.includes(server));

  // A sign-in left halfway takes a connector's place, so whoever can finish or remove it sees it.
  const shown = carriers.filter((server) => server.editable || !isUnfinished(server));

  if (!addable && !shown.length && !custom.length) return null;

  return (
    <section aria-labelledby={id} className="space-y-3">
      <SectionHeader
        id={id}
        shared={scope === 'org'}
        onAdd={addable ? () => setAdding(true) : undefined}
      />
      {(shown.length > 0 || custom.length > 0) && (
        <ul className="flex flex-col gap-3">
          {shown.map((server) => (
            <ConnectedApps
              key={server.id}
              server={server}
              connecting={connect.isPending}
              onManage={(app) => connect.mutate({ app, serverId: server.id })}
            />
          ))}
          {custom.map((server) => (
            <ConnectorRow key={server.id} server={server} onEdit={() => setEditing(server)} />
          ))}
        </ul>
      )}
      {addable && (
        <AppPicker
          scope={scope}
          popular={popular}
          connected={shown.flatMap(({ apps }) => apps.map(({ slug }) => slug))}
          connect={connect}
        />
      )}
      {adding && <AddConnectorSheet scope={scope} onClose={() => setAdding(false)} />}
      {editing && <EditConnectorSheet server={editing} onClose={() => setEditing(null)} />}
    </section>
  );
};
