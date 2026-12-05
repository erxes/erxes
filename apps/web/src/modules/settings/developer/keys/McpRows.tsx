import { orpc } from '@erxes/core-contract/client';
import { IconPlug } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Switch } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useCan } from '~/modules/auth/session';
import { isLimited } from './keyDraft';
import type { DraftProps } from './keyParts';

export const McpRows = ({ draft, onChange }: DraftProps) => {
  const { t } = useTranslation('settings', { keyPrefix: 'api-keys.form' });
  const can = useCan();
  const enabled = draft.kind === 'regular' && can('assistant.manage');
  const servers = useQuery(orpc.assistant.mcpServers.queryOptions({ input: {}, enabled }));
  const shared = (servers.data?.data ?? []).filter((server) => server.scope === 'org');

  if (!enabled || !shared.length) return null;

  const toggle = (id: string, on: boolean) =>
    onChange({
      ...draft,
      mcpServers: on
        ? [...new Set([...draft.mcpServers, id])]
        : draft.mcpServers.filter((server) => server !== id),
    });

  return (
    <div className="pb-1">
      <p className="pt-4 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {t('mcp-title', 'MCP connectors')}
      </p>
      <div className="divide-y">
        {shared.map((server) => (
          <label
            key={server.id}
            htmlFor={`mcp-${server.id}`}
            className="flex items-center gap-3 py-3"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-background">
              <IconPlug className="size-4 text-muted-foreground" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{server.name}</span>
              <span className="block text-xs text-muted-foreground">
                {t('mcp-tools', '{{count}} tools', { count: server.tools.length })}
              </span>
            </span>
            <Switch
              id={`mcp-${server.id}`}
              checked={draft.mcpServers.includes(server.id)}
              disabled={isLimited(draft)}
              onCheckedChange={(next) => toggle(server.id, next)}
            />
          </label>
        ))}
      </div>
    </div>
  );
};
