import type { McpServer } from '@erxes/core-contract/mcpServers';
import {
  IconDots,
  IconLogin2,
  IconPencil,
  IconPlugConnectedX,
  IconRefresh,
  IconTrash,
} from '@tabler/icons-react';
import { Badge, Button, DropdownMenu, IconTip, Switch, useConfirm } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useAppliedTheme } from '~/modules/app/ThemeEffect';
import {
  isUnfinished,
  useRemoveConnector,
  useSignIn,
  useSyncConnector,
  useUpdateConnector,
} from './useConnectors';

const STATUS_VARIANT = { active: 'success', needs_auth: 'warning', disabled: 'muted' } as const;

export const StatusBadge = ({ status }: Pick<McpServer, 'status'>) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  const text = {
    active: t('status-active', 'Active'),
    needs_auth: t('status-needs-auth', 'Needs sign-in'),
    disabled: t('status-disabled', 'Off'),
  }[status];

  return <Badge variant={STATUS_VARIANT[status]}>{text}</Badge>;
};

interface ControlsProps {
  server: McpServer;
  /** Left out for the member's apps: One holds them, so there is no address or key to edit. */
  onEdit?: () => void;
}

const ControlsMenu = ({ server, onEdit }: ControlsProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { confirm } = useConfirm();
  const remove = useRemoveConnector();
  const signIn = useSignIn();

  const removal = () => {
    if (onEdit) {
      return {
        label: t('remove', 'Remove'),
        message: t('remove-confirm', 'Remove {{name}}? Its tools stop working.', {
          name: server.name,
        }),
      };
    }

    if (isUnfinished(server)) {
      return {
        label: t('remove', 'Remove'),
        message: t('unfinished-confirm', 'Remove this sign-in? No app is connected through it.'),
      };
    }

    return {
      label: t('disconnect-all', 'Disconnect all apps'),
      message: t('disconnect-confirm', 'Disconnect all apps? The assistant stops using them.'),
    };
  };

  const { label, message } = removal();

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
        {onEdit && (
          <>
            {server.auth === 'oauth' && server.status === 'active' && (
              <DropdownMenu.Item onClick={() => signIn.mutate({ id: server.id })}>
                <IconLogin2 />
                {t('manage-access', 'Manage access')}
              </DropdownMenu.Item>
            )}
            <DropdownMenu.Item onClick={onEdit}>
              <IconPencil />
              {t('edit', 'Edit connector')}
            </DropdownMenu.Item>
            <DropdownMenu.Separator />
          </>
        )}
        <DropdownMenu.Item
          variant="destructive"
          onClick={() =>
            void confirm({ message, options: { okLabel: label } }).then(() =>
              remove.mutate({ id: server.id }),
            )
          }
        >
          {onEdit ? <IconTrash /> : <IconPlugConnectedX />}
          {label}
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

/** Sync or sign in again, pause, and the rest of what its owner can do with a connector. */
export const ConnectorControls = ({ server, onEdit }: ControlsProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const theme = useAppliedTheme();
  const sync = useSyncConnector(onEdit ? 'tools' : 'apps');
  const signIn = useSignIn();
  const update = useUpdateConnector();
  const reconnect = server.auth === 'oauth' && server.status === 'needs_auth';
  const syncLabel = onEdit ? t('sync', 'Sync tools') : t('sync-apps', 'Sync apps');

  return (
    <>
      {reconnect ? (
        <Button
          size="sm"
          variant="outline"
          disabled={signIn.isPending}
          onClick={() => signIn.mutate({ id: server.id, theme })}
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
      <Switch
        aria-label={t('enabled', 'On')}
        checked={update.variables?.enabled ?? server.status !== 'disabled'}
        disabled={update.isPending}
        onCheckedChange={(enabled) => update.mutate({ id: server.id, enabled })}
      />
      <ControlsMenu server={server} onEdit={onEdit} />
    </>
  );
};
