import type { IntegrationScope } from '@erxes/core-contract';
import type { CatalogApp } from '@erxes/core-contract/mcpApps';
import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconLayoutGrid, IconPlus } from '@tabler/icons-react';
import { Badge, Button, useFormat, useToast } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppConnect } from './AppConnect';
import { AppDirectory } from './AppDirectory';
import { AppRow } from './AppRow';
import { AppTile } from './AppTile';
import { ConnectorRow } from './ConnectorRow';
import { AddConnectorSheet, EditConnectorSheet } from './ConnectorSheet';
import { useAppConnect } from './useAppConnect';
import { useAppCatalog } from './useConnectors';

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
  browsing,
  onBrowse,
  ...picking
}: {
  scope: IntegrationScope;
  popular: CatalogApp[];
  connected: string[];
  connecting: string | null;
  onConnect: (slug: string) => void;
  browsing: boolean;
  onBrowse: (browsing: boolean) => void;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { number } = useFormat();
  const catalog = useAppCatalog();
  const { connected, ...tile } = picking;

  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {offered(popular, scope, connected).map((app) => (
          <AppTile key={app.slug} app={app} variant="outline" {...tile} />
        ))}
      </div>
      <Button variant="secondary" size="lg" className="w-full" onClick={() => onBrowse(true)}>
        <IconLayoutGrid />
        {t('browse', 'Browse all apps')}
        {catalog.data && <Badge variant="muted">{number(catalog.data.data.length)}</Badge>}
      </Button>
      {browsing && (
        <AppDirectory
          scope={scope}
          popular={popular}
          onClose={() => onBrowse(false)}
          {...picking}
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
              'They act through the account you sign in with, so use a company account.',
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
  appsEnabled,
  popular,
  addable,
}: {
  scope: IntegrationScope;
  servers: McpServer[];
  appsEnabled: boolean;
  popular: CatalogApp[];
  addable: boolean;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { toast } = useToast();
  const id = useId();
  const [browsing, setBrowsing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<McpServer | null>(null);
  const rows = servers.filter((server) => server.scope === scope);
  const apps = rows.filter(({ transport }) => transport === 'vault');
  const custom = rows.filter((server) => !apps.includes(server));

  const flow = useAppConnect({
    onConnected: ({ name }) => {
      setBrowsing(false);
      toast({
        variant: 'success',
        title: t('app-connected', '{{name}} is connected', { name }),
      });
    },
  });

  if (!addable && !rows.length) return null;

  return (
    <section aria-labelledby={id} className="space-y-3">
      <SectionHeader
        id={id}
        shared={scope === 'org'}
        onAdd={addable ? () => setAdding(true) : undefined}
      />
      {rows.length > 0 && (
        <ul className="flex flex-col gap-3">
          {apps.map((server) => (
            <AppRow
              key={server.id}
              server={server}
              connecting={flow.connecting !== null}
              onReconnect={(slug) =>
                flow.connect({ slug, scope, name: server.name, reconnectId: server.id })
              }
            />
          ))}
          {custom.map((server) => (
            <ConnectorRow key={server.id} server={server} onEdit={() => setEditing(server)} />
          ))}
        </ul>
      )}
      {addable && appsEnabled && (
        <AppPicker
          scope={scope}
          popular={popular}
          connected={apps.flatMap((server) => server.apps.map(({ slug }) => slug))}
          connecting={flow.connecting}
          onConnect={(slug) => flow.connect({ slug, scope })}
          browsing={browsing && !flow.current}
          onBrowse={setBrowsing}
        />
      )}
      <AppConnect flow={flow} />
      {adding && <AddConnectorSheet scope={scope} onClose={() => setAdding(false)} />}
      {editing && <EditConnectorSheet server={editing} onClose={() => setEditing(null)} />}
    </section>
  );
};
