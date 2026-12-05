import type { McpServer } from '@erxes/core-contract/mcpServers';
import {
  IconChevronDown,
  IconDots,
  IconLogin2,
  IconPencil,
  IconPlug,
  IconRefresh,
  IconTrash,
} from '@tabler/icons-react';
import { Badge, Button, Collapsible, DropdownMenu, IconTip, Switch, useConfirm } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import {
  useRemoveConnector,
  useSignIn,
  useSyncConnector,
  useUpdateConnector,
} from './useConnectors';

const STATUS_VARIANT = { active: 'success', needs_auth: 'warning', disabled: 'muted' } as const;

const ToolList = ({ server }: { server: McpServer }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  return (
    <ul className="divide-y border-t">
      {server.tools.map((tool) => (
        <li key={tool.name} className="flex items-start gap-3 px-4 py-2">
          <span className="min-w-0 flex-1">
            <code className="block truncate text-xs font-medium">{tool.title ?? tool.name}</code>
            {tool.description && (
              <span className="line-clamp-2 text-xs text-muted-foreground">{tool.description}</span>
            )}
          </span>
          <Badge variant={tool.readOnly ? 'muted' : 'secondary'} size="sm">
            {tool.readOnly ? t('reads', 'Reads') : t('writes', 'Writes')}
          </Badge>
        </li>
      ))}
    </ul>
  );
};

const RowMenu = ({ server, onEdit }: { server: McpServer; onEdit: () => void }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { confirm } = useConfirm();
  const remove = useRemoveConnector();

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

const RowActions = ({ server, onEdit }: { server: McpServer; onEdit: () => void }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const sync = useSyncConnector();
  const signIn = useSignIn();
  const update = useUpdateConnector();
  const reconnect = server.auth === 'oauth' && server.status === 'needs_auth';

  return (
    <>
      {reconnect ? (
        <Button
          size="sm"
          variant="outline"
          disabled={signIn.isPending}
          onClick={() => signIn.mutate({ id: server.id })}
        >
          <IconLogin2 />
          {t('reconnect', 'Sign in')}
        </Button>
      ) : (
        <IconTip label={t('sync', 'Sync tools')}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('sync', 'Sync tools')}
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
      <RowMenu server={server} onEdit={onEdit} />
    </>
  );
};

export const ConnectorRow = ({ server, onEdit }: { server: McpServer; onEdit: () => void }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  const status = {
    active: t('status-active', 'Active'),
    needs_auth: t('status-needs-auth', 'Needs sign-in'),
    disabled: t('status-disabled', 'Off'),
  }[server.status];

  return (
    <li className="overflow-hidden rounded-lg border bg-background">
      <Collapsible className="group/connector">
        <div className="flex items-center gap-3 p-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted">
            <IconPlug className="size-4 text-muted-foreground" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="truncate font-medium">{server.name}</span>
              <Badge variant="muted" size="sm">
                {server.scope === 'org'
                  ? t('scope-org', 'Organization')
                  : t('scope-personal', 'Personal')}
              </Badge>
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {server.lastError ?? server.url}
            </span>
          </span>
          <Badge variant={STATUS_VARIANT[server.status]}>{status}</Badge>
          <Collapsible.Trigger disabled={!server.tools.length}>
            <span className="flex items-center gap-1 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted">
              {t('tools', '{{count}} tools', { count: server.tools.length })}
              <IconChevronDown className="size-4 transition-transform group-data-open/connector:rotate-180" />
            </span>
          </Collapsible.Trigger>
          {server.editable && <RowActions server={server} onEdit={onEdit} />}
        </div>
        <Collapsible.Panel>
          <ToolList server={server} />
        </Collapsible.Panel>
      </Collapsible>
    </li>
  );
};
