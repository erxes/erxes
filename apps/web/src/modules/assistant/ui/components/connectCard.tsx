import type { IntegrationScope } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconCircleCheck, IconPlugConnected } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { parseAsString, useQueryStates } from 'nuqs';
import { useLocation } from 'react-router-dom';

export interface Connected {
  kind: 'integration' | 'mcp';
  id: string;
  name: string;
  toolsCount?: number;
}

export interface Returned {
  done: Connected | null;
  error: string | null;
}

export interface ConnectProps {
  target: string | undefined;
  label: string | undefined;
  scope: IntegrationScope | undefined;
  live: boolean;
  returned: Returned;
  onDone: (connected: Connected) => void;
}

export const ConnectCard = ({
  title,
  mark,
  children,
}: {
  title: string;
  mark?: ReactNode;
  children: ReactNode;
}) => (
  <div className="flex w-full max-w-100 min-w-0 flex-col gap-3 rounded-lg border bg-background p-3">
    <div className="flex min-w-0 items-center gap-2 text-sm font-medium">
      {mark ?? (
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-muted">
          <IconPlugConnected aria-hidden className="size-4 text-muted-foreground" />
        </span>
      )}
      <span className="truncate">{title}</span>
    </div>
    {children}
  </div>
);

export const ConnectedRow = ({ onAgain }: { onAgain?: () => void }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });

  return (
    <div className="flex items-center gap-2 rounded-md bg-(--success)/10 px-2.5 py-1.5 text-sm text-(--success-text)">
      <IconCircleCheck aria-hidden className="size-4 shrink-0" />
      <span className="flex-1">{t('connected', 'Connected')}</span>
      {onAgain && (
        <Button size="sm" variant="ghost" onClick={onAgain}>
          {t('add-another', 'Add another')}
        </Button>
      )}
    </div>
  );
};

export const Problem = ({ text }: { text: string | null }) =>
  text ? <p className="text-xs text-destructive-text">{text}</p> : null;

export const useReturnTo = () => {
  const { pathname, search } = useLocation();

  return `${pathname}${search}`;
};

export const mcpConnected = (server: McpServer): Connected => ({
  kind: 'mcp',
  id: server.id,
  name: server.name,
  toolsCount: server.tools.length,
});

export const useSignInReturn = (
  kind: Connected['kind'],
  target: string | undefined,
  live: boolean,
) => {
  const [params, setParams] = useQueryStates({ connected: parseAsString, error: parseAsString });
  const id = live ? params.connected : null;

  const servers = useQuery(
    orpc.assistant.mcpServers.queryOptions({ input: {}, enabled: Boolean(id) && kind === 'mcp' }),
  );

  const connections = useQuery(
    orpc.integrations.connections.queryOptions({
      input: {},
      enabled: Boolean(id) && kind === 'integration',
    }),
  );

  const server = servers.data?.data.find((row) => row.id === id && (!target || row.url === target));
  const connection = connections.data?.data.find((row) => row.id === id && row.key === target);

  const claimed: Connected | null =
    (server && mcpConnected(server)) ??
    (connection ? { kind, id: connection.id, name: connection.name } : null);

  return {
    claimed,
    failed: live && !params.connected && Boolean(params.error),
    clear: () => setParams({ connected: null, error: null }),
  };
};
