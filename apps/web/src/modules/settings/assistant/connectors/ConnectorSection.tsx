import type { CatalogApp } from '@erxes/core-contract/mcpApps';
import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconLayoutGrid } from '@tabler/icons-react';
import { Badge, Button, useFormat } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ListSection } from '../../components/ListSection';
import { AppConnect } from './AppConnect';
import { AppDirectory } from './AppDirectory';
import { type AppPicking, AppTiles, connectedSlugs, suggestedApps } from './AppTile';
import { appsFirst, ConnectorItem } from './ConnectorItem';
import { CustomMcpButton } from './CustomMcpButton';
import { useSettingsAppConnect } from './useAppConnect';
import { useAppCatalog } from './useConnectors';

const AppPicker = ({
  popular,
  browsing,
  onBrowse,
  ...picking
}: AppPicking & {
  popular: CatalogApp[];
  browsing: boolean;
  onBrowse: (browsing: boolean) => void;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { number } = useFormat();
  const catalog = useAppCatalog();

  return (
    <>
      <AppTiles apps={suggestedApps(popular, picking.connected)} {...picking} />
      <Button variant="secondary" size="lg" className="w-full" onClick={() => onBrowse(true)}>
        <IconLayoutGrid />
        {t('browse', 'Browse all apps')}
        {catalog.data && <Badge variant="muted">{number(catalog.data.data.length)}</Badge>}
      </Button>
      {browsing && <AppDirectory popular={popular} onClose={() => onBrowse(false)} {...picking} />}
    </>
  );
};

/** What the member's own assistant uses: the apps and servers they connected for themselves. */
export const ConnectorSection = ({
  servers,
  appsEnabled,
  popular,
}: {
  servers: McpServer[];
  appsEnabled: boolean;
  popular: CatalogApp[];
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const [browsing, setBrowsing] = useState(false);
  const flow = useSettingsAppConnect(() => setBrowsing(false));

  return (
    <ListSection
      title={t('yours', 'Yours')}
      description={t('yours-help', 'Only your assistant uses these.')}
      action={<CustomMcpButton scope="personal" />}
    >
      {servers.length > 0 && (
        <ul className="divide-y rounded-lg border bg-background">
          {appsFirst(servers).map((server) => (
            <ConnectorItem key={server.id} server={server} flow={flow} />
          ))}
        </ul>
      )}
      {appsEnabled && (
        <AppPicker
          popular={popular}
          connected={connectedSlugs(servers)}
          connecting={flow.connecting}
          onConnect={(slug) => flow.connect({ slug, scope: 'personal' })}
          browsing={browsing && !flow.current}
          onBrowse={setBrowsing}
        />
      )}
      <AppConnect flow={flow} />
    </ListSection>
  );
};
