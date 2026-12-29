import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconDots, IconLogin2, IconPencil, IconRefresh, IconTrash } from '@tabler/icons-react';
import { Button, DropdownMenu, IconTip, Switch, useConfirm } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import {
  useRemoveConnector,
  useSignIn,
  useSyncConnector,
  useUpdateConnector,
} from './useConnectors';

export const EnabledSwitch = ({ server }: { server: McpServer }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const update = useUpdateConnector();
  const asked = update.isPending ? update.variables.enabled : undefined;

  return (
    <Switch
      aria-label={t('enabled', 'On')}
      checked={asked ?? server.status !== 'disabled'}
      disabled={update.isPending}
      onCheckedChange={(enabled) => update.mutate({ id: server.id, enabled })}
    />
  );
};

interface ControlsProps {
  server: McpServer;
  /** The page a sign-in comes back to, when it isn't Connectors. */
  returnTo?: string;
  onEdit: () => void;
}

const ControlsMenu = ({ server, returnTo, onEdit }: ControlsProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { confirm } = useConfirm();
  const remove = useRemoveConnector(t('removed', 'Connector removed'));
  const signIn = useSignIn();

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('actions', 'Actions for {{name}}', { name: server.name })}
          />
        }
      >
        <IconDots />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        {server.auth === 'oauth' && server.status === 'active' && (
          <DropdownMenu.Item onClick={() => signIn.mutate({ id: server.id, returnTo })}>
            <IconLogin2 />
            {t('manage-access', 'Manage access')}
          </DropdownMenu.Item>
        )}
        <DropdownMenu.Item onClick={onEdit}>
          <IconPencil />
          {t('edit', 'Edit connector')}
        </DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Item
          variant="destructive"
          onClick={() =>
            void confirm({
              message: t('remove-confirm', 'Remove {{name}}? Its tools stop working.', {
                name: server.name,
              }),
              options: { okLabel: t('remove', 'Remove') },
            }).then(() => remove.mutate({ id: server.id }))
          }
        >
          <IconTrash />
          {t('remove', 'Remove')}
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

/** Sync or sign in again, pause, and the rest of what its owner can do with a connector. */
export const ConnectorControls = ({ server, returnTo, onEdit }: ControlsProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const sync = useSyncConnector();
  const signIn = useSignIn();
  const reconnect = server.auth === 'oauth' && server.status === 'needs_auth';
  const syncLabel = t('sync', 'Sync tools');

  return (
    <>
      {reconnect ? (
        <Button
          size="sm"
          variant="outline"
          disabled={signIn.isPending}
          onClick={() => signIn.mutate({ id: server.id, returnTo })}
        >
          <IconLogin2 />
          {t('reconnect', 'Sign in')}
        </Button>
      ) : (
        <IconTip label={syncLabel}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={syncLabel}
            disabled={sync.isPending || server.status === 'disabled'}
            onClick={() => sync.mutate({ id: server.id })}
          >
            <IconRefresh className={sync.isPending ? 'animate-spin' : undefined} />
          </Button>
        </IconTip>
      )}
      <EnabledSwitch server={server} />
      <ControlsMenu server={server} returnTo={returnTo} onEdit={onEdit} />
    </>
  );
};
