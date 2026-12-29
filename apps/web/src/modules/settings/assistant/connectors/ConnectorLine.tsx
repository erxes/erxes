import type { McpServer } from '@erxes/core-contract/mcpServers';
import { Badge } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ConnectorIcon } from '~/modules/assistant/ConnectorIcon';

const STATUS_VARIANT = { active: 'success', needs_auth: 'warning', disabled: 'muted' } as const;

const StatusBadge = ({ status }: Pick<McpServer, 'status'>) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  const text = {
    active: t('status-active', 'Active'),
    needs_auth: t('status-needs-auth', 'Needs sign-in'),
    disabled: t('status-disabled', 'Off'),
  }[status];

  return <Badge variant={STATUS_VARIANT[status]}>{text}</Badge>;
};

/** A connector's icon, name and state, then its controls, which go below them on a phone. */
export const ConnectorLine = ({
  server,
  note,
  children,
}: {
  server: McpServer;
  note: string | null | undefined;
  children: ReactNode;
}) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
    <span className="flex min-w-0 flex-1 basis-48 items-center gap-3">
      <ConnectorIcon iconUrl={server.iconUrl} name={server.name} size="lg" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{server.name}</span>
        {note && <span className="line-clamp-2 text-xs text-muted-foreground">{note}</span>}
      </span>
    </span>
    <span className="ml-auto flex items-center gap-2">
      <StatusBadge status={server.status} />
      {children}
    </span>
  </div>
);
