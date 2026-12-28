import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconChevronDown } from '@tabler/icons-react';
import { Badge, Collapsible } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ConnectorIcon } from '~/modules/assistant/ConnectorIcon';
import { ConnectorControls, StatusBadge } from './ConnectorControls';
import { hostOf } from './hostOf';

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

export const ConnectorRow = ({ server, onEdit }: { server: McpServer; onEdit: () => void }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  return (
    <li className="overflow-hidden rounded-lg border bg-background">
      <Collapsible className="group/connector">
        <div className="flex items-center gap-3 p-4">
          <ConnectorIcon iconUrl={server.iconUrl} name={server.name} size="lg" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{server.name}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {server.lastError ?? hostOf(server.url)}
            </span>
          </span>
          <StatusBadge status={server.status} />
          <Collapsible.Trigger disabled={!server.tools.length}>
            <span className="flex items-center gap-1 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted">
              {t('tools', '{{count}} tools', { count: server.tools.length })}
              <IconChevronDown className="size-4 transition-transform group-data-open/connector:rotate-180" />
            </span>
          </Collapsible.Trigger>
          {server.editable && <ConnectorControls server={server} onEdit={onEdit} />}
        </div>
        <Collapsible.Panel>
          <ToolList server={server} />
        </Collapsible.Panel>
      </Collapsible>
    </li>
  );
};
