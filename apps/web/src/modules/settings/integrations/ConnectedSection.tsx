import type { VaultConnection } from '@erxes/core-contract';
import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconChevronRight, IconPlugConnected } from '@tabler/icons-react';
import { Button, Empty } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { ConnectorItem } from '../assistant/connectors/ConnectorItem';
import type { AppConnectFlow } from '../assistant/connectors/useAppConnect';
import { ListSection } from '../components/ListSection';
import { ConnectionRow } from '../vault/ConnectionList';
import { connectionsOf, useConnections } from '../vault/useVault';
import { type Integration, textMatcher, useIntegrations } from './catalog';
import {
  IntegrationMark,
  IntegrationStatusBadge,
  useIntegrationText,
} from './IntegrationStatusBadge';

/** What is connected: an app or MCP server, a service's connection, or a service set up as one. */
type Connected = { id: string; words: string[]; urgent: boolean } & (
  | { kind: 'connector'; server: McpServer }
  | { kind: 'connection'; connection: VaultConnection; integration: Integration }
  | { kind: 'service'; integration: Integration }
);

const needsAttention = ({ status }: Integration) => status.state === 'attention';

/** Everything the organisation has connected, what needs someone first; `items` match the search. */
export const useConnected = (search: string, servers: McpServer[]) => {
  const { integrations } = useIntegrations();
  const query = useConnections();
  const textOf = useIntegrationText();
  const matches = textMatcher(search);

  const connections = connectionsOf(
    query.data?.data ?? [],
    integrations.filter(({ keyed }) => keyed),
  );

  const listed = new Set(connections.map(({ integration }) => integration.slug));

  const all: Connected[] = [
    ...servers.map((server) => ({
      kind: 'connector' as const,
      id: server.id,
      words: [server.name, ...server.apps.map(({ name }) => name)],
      urgent: server.status === 'needs_auth',
      server,
    })),
    ...connections.map(({ connection, integration }) => ({
      kind: 'connection' as const,
      id: connection.id,
      words: [connection.name, textOf(integration).name],
      urgent: needsAttention(integration),
      connection,
      integration,
    })),
    ...integrations
      .filter(({ slug, status }) => status.state !== 'not-set-up' && !listed.has(slug))
      .map((integration) => ({
        kind: 'service' as const,
        id: integration.slug,
        words: [textOf(integration).name],
        urgent: needsAttention(integration),
        integration,
      })),
  ];

  return {
    query,
    total: all.length,
    items: all
      .filter(({ words }) => matches(...words))
      .toSorted((a, b) => Number(b.urgent) - Number(a.urgent)),
  };
};

const SetUpRow = ({ integration }: { integration: Integration }) => {
  const { name } = useIntegrationText()(integration);

  return (
    <li>
      <Link
        to={paths.settings.integration(integration.slug)}
        className="flex items-center gap-3 p-3 text-sm transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary"
      >
        <IntegrationMark integration={integration} size="sm" />
        <span className="min-w-0 flex-1 font-medium">{name}</span>
        <IntegrationStatusBadge status={integration.status} />
        <IconChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
};

const ConnectedItem = ({ item, flow }: { item: Connected; flow: AppConnectFlow }) => {
  if (item.kind === 'connector') {
    return (
      <ConnectorItem server={item.server} flow={flow} returnTo={paths.settings.integrations} />
    );
  }

  if (item.kind === 'connection') {
    return (
      <ConnectionRow connection={item.connection} integration={item.integration} showService />
    );
  }

  return <SetUpRow integration={item.integration} />;
};

export const ConnectedSection = ({ items, flow }: { items: Connected[]; flow: AppConnectFlow }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations' });

  return (
    <ListSection title={t('view.connected', 'Connected')} count={items.length}>
      <ul className="divide-y rounded-lg border bg-background">
        {items.map((item) => (
          <ConnectedItem key={item.id} item={item} flow={flow} />
        ))}
      </ul>
    </ListSection>
  );
};

export const NothingConnected = ({ onBrowse }: { onBrowse: () => void }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations' });

  return (
    <Empty variant="outline" size="sm">
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconPlugConnected />
        </Empty.Media>
        <Empty.Title>{t('nothing-connected', 'Nothing is connected yet.')}</Empty.Title>
      </Empty.Header>
      <Empty.Content>
        <Button onClick={onBrowse}>{t('browse-all', 'Browse integrations')}</Button>
      </Empty.Content>
    </Empty>
  );
};
