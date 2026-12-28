import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconExternalLink, IconRefresh } from '@tabler/icons-react';
import { Button, buttonVariants, Empty } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ConnectorIcon } from '~/modules/assistant/ConnectorIcon';
import { ConnectorControls, StatusBadge } from './ConnectorControls';
import { isUnfinished, useSyncConnector } from './useConnectors';

const ONE_URL = 'https://app.withone.ai';

/** Signed in, with no app behind it yet: apps are connected in One, and a sync brings them here. */
const NoApps = ({ server }: { server: McpServer }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const sync = useSyncConnector('apps');

  return (
    <Empty size="sm">
      <Empty.Header>
        <Empty.Title>{t('no-apps', 'No app connected yet')}</Empty.Title>
        {server.editable && (
          <Empty.Description>
            {t('no-apps-help', 'Connect your apps in One, then sync them here.')}
          </Empty.Description>
        )}
      </Empty.Header>
      {server.editable && (
        <div className="flex flex-wrap justify-center gap-2">
          <a href={ONE_URL} target="_blank" rel="noreferrer" className={buttonVariants()}>
            <IconExternalLink />
            {t('open-one', 'Open One')}
          </a>
          <Button
            variant="outline"
            disabled={sync.isPending}
            onClick={() => sync.mutate({ id: server.id })}
          >
            <IconRefresh className={sync.isPending ? 'animate-spin' : undefined} />
            {t('sync-apps', 'Sync apps')}
          </Button>
        </div>
      )}
    </Empty>
  );
};

/** The apps one side signed in to, each with its own row; pausing or syncing covers them all. */
export const ConnectedApps = ({
  server,
  connecting,
  onManage,
}: {
  server: McpServer;
  connecting: boolean;
  onManage: (slug: string) => void;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  const unfinished = isUnfinished(server);

  const note = {
    active: server.lastError,
    needs_auth: unfinished
      ? t('unfinished-help', 'Sign in to connect your apps, or remove it')
      : t('apps-expired', 'Sign in again to keep using these'),
    disabled: t('apps-paused', 'Paused: the assistant can’t use these'),
  }[server.status];

  return (
    <li className="divide-y overflow-hidden rounded-lg border bg-background">
      <div className="flex min-h-12 items-center gap-3 bg-muted/40 px-4 py-2">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">
            {unfinished
              ? t('unfinished', 'Sign-in not finished')
              : t('connected-apps', 'Connected apps')}
          </span>
          {note && <span className="block truncate text-xs text-muted-foreground">{note}</span>}
        </span>
        {server.editable && <ConnectorControls server={server} />}
      </div>
      {server.status === 'active' && !server.apps.length && <NoApps server={server} />}
      {server.apps.length > 0 && (
        <ul className="divide-y">
          {server.apps.map(({ slug, name, iconUrl }) => (
            <li key={slug} className="flex items-center gap-3 px-4 py-3">
              <ConnectorIcon iconUrl={iconUrl} name={name} size="lg" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
              <StatusBadge status={server.status} />
              {server.editable && (
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={t('manage-named', 'Manage {{name}}', { name })}
                  disabled={connecting}
                  onClick={() => onManage(slug)}
                >
                  {t('manage', 'Manage')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
};
