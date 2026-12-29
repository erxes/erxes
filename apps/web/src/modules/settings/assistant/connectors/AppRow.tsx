import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconPlugConnected, IconPlugConnectedX } from '@tabler/icons-react';
import { Button, IconTip, useConfirm } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { EnabledSwitch } from './ConnectorControls';
import { ConnectorLine } from './ConnectorLine';
import { useRemoveConnector } from './useConnectors';

const Disconnect = ({ server: { id, name } }: { server: McpServer }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { confirm } = useConfirm();
  const remove = useRemoveConnector(t('disconnected', '{{name}} disconnected', { name }));
  const label = t('disconnect-named', 'Disconnect {{name}}', { name });

  const ask = async () => {
    await confirm({
      message: t('disconnect-confirm', 'Disconnect {{name}}? The assistant stops using it.', {
        name,
      }),
      options: { okLabel: t('disconnect', 'Disconnect') },
    });
    remove.mutate({ id });
  };

  return (
    <IconTip label={label}>
      <Button
        variant="ghost"
        size="icon"
        aria-label={label}
        disabled={remove.isPending}
        onClick={() => void ask()}
      >
        <IconPlugConnectedX />
      </Button>
    </IconTip>
  );
};

/** One connected app, such as Gmail: whether the assistant may use it, and its way out. */
export const AppRow = ({
  server,
  connecting,
  onReconnect,
}: {
  server: McpServer;
  connecting: boolean;
  onReconnect: (slug: string) => void;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const [app] = server.apps;

  const note = {
    active: server.lastError ?? (app?.name === server.name ? null : app?.name),
    needs_auth: t('app-expired', 'Connect it again to keep using it'),
    disabled: t('app-paused', 'Paused: the assistant can’t use it'),
  }[server.status];

  return (
    <li>
      <ConnectorLine server={server} note={note}>
        {server.editable && (
          <>
            {app && server.status === 'needs_auth' && (
              <Button
                size="sm"
                variant="outline"
                disabled={connecting}
                onClick={() => onReconnect(app.slug)}
              >
                <IconPlugConnected />
                {t('reconnect-app', 'Reconnect')}
              </Button>
            )}
            <EnabledSwitch server={server} />
            <Disconnect server={server} />
          </>
        )}
      </ConnectorLine>
    </li>
  );
};
