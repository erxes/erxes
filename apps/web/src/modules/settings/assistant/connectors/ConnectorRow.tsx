import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconChevronDown } from '@tabler/icons-react';
import { Badge, Collapsible } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConnectorControls } from './ConnectorControls';
import { ConnectorLine } from './ConnectorLine';
import { EditConnectorSheet } from './ConnectorSheet';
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

/** One custom MCP server: its tools, its sign-in, and the rest of what its owner can do. */
export const ConnectorRow = ({ server, returnTo }: { server: McpServer; returnTo?: string }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const [editing, setEditing] = useState(false);

  return (
    <li>
      <Collapsible className="group/connector">
        <ConnectorLine server={server} note={server.lastError ?? hostOf(server.url)}>
          <Collapsible.Trigger disabled={!server.tools.length}>
            <span className="flex items-center gap-1 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted">
              {t('tools', '{{count}} tools', { count: server.tools.length })}
              <IconChevronDown className="size-4 transition-transform group-data-open/connector:rotate-180" />
            </span>
          </Collapsible.Trigger>
          {server.editable && (
            <ConnectorControls
              server={server}
              returnTo={returnTo}
              onEdit={() => setEditing(true)}
            />
          )}
        </ConnectorLine>
        <Collapsible.Panel>
          <ToolList server={server} />
        </Collapsible.Panel>
      </Collapsible>
      {editing && <EditConnectorSheet server={server} onClose={() => setEditing(false)} />}
    </li>
  );
};
