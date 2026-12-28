import type { IntegrationScope } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconCircleCheck, IconPlugConnected } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, stored } from 'erxes-ui';
import { useAtom, useSetAtom } from 'jotai';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { parseAsString, useQueryStates } from 'nuqs';
import { useLocation } from 'react-router-dom';
import { z } from 'zod';

export interface Connected {
  kind: 'integration' | 'app' | 'mcp';
  id: string;
  name: string;
  toolsCount?: number;
}

export interface Returned {
  done: Connected | null;
  error: string | null;
  retry?: () => void;
}

export interface ConnectProps {
  card: string;
  target: string | undefined;
  label: string | undefined;
  scope: IntegrationScope | undefined;
  live: boolean;
  returned: Returned;
  onDone: (connected: Connected) => void;
  onAsk: (name: string, reason: string) => void;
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

export const Problem = ({
  text,
  onRetry,
  children,
}: {
  text: string | null;
  onRetry?: () => void;
  children?: ReactNode;
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'query-state' });

  if (!text) return null;

  return (
    <div role="alert" className="flex items-center gap-2">
      <p className="flex-1 text-xs text-destructive-text">{text}</p>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          {t('retry')}
        </Button>
      )}
      {children}
    </div>
  );
};

const RETURN_PARAMS = ['connected', 'error'];

export const useReturnTo = () => {
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search);

  RETURN_PARAMS.forEach((name) => params.delete(name));

  const rest = params.toString();

  return rest ? `${pathname}?${rest}` : pathname;
};

const signInCardState = stored({
  key: 'erxes:assistant:sign-in-card',
  schema: z.string().nullable(),
  initial: null,
  session: true,
});

export const useRememberSignIn = () => useSetAtom(signInCardState);

export const mcpConnected = (server: McpServer): Connected => ({
  kind: 'mcp',
  id: server.id,
  name: server.name,
  toolsCount: server.tools.length,
});

/** What the server a sign-in returned to brings this card: its own tools, or the app it asked for. */
const broughtBy = (
  server: McpServer | undefined,
  kind: Connected['kind'],
  target: string | undefined,
): Connected | null => {
  if (!server) return null;

  if (kind === 'mcp') return !target || server.url === target ? mcpConnected(server) : null;

  const app = server.apps.find(({ slug }) => slug === target);

  return app ? { kind, id: app.slug, name: app.name } : null;
};

export const useSignInReturn = (
  kind: Connected['kind'],
  target: string | undefined,
  live: boolean,
  card: string,
) => {
  const [params, setParams] = useQueryStates({ connected: parseAsString, error: parseAsString });
  const [starter, setStarter] = useAtom(signInCardState);
  const mine = live && starter === card;
  const id = mine || (live && !starter && target) ? params.connected : null;
  const carried = kind !== 'integration';

  const servers = useQuery(
    orpc.assistant.mcpServers.queryOptions({ input: {}, enabled: Boolean(id) && carried }),
  );

  const connections = useQuery(
    orpc.integrations.connections.queryOptions({
      input: {},
      enabled: Boolean(id) && !carried,
    }),
  );

  const lookup = carried ? servers : connections;
  const server = servers.data?.data.find((row) => row.id === id);
  const connection = connections.data?.data.find((row) => row.id === id && row.key === target);

  const claimed: Connected | null = carried
    ? broughtBy(server, kind, target)
    : connection
      ? { kind, id: connection.id, name: connection.name }
      : null;

  const denied = mine && !params.connected && Boolean(params.error);
  const lost = mine && Boolean(id) && lookup.isSuccess && !claimed;

  return {
    claimed,
    failed: denied || lost,
    lookup:
      id && lookup.isError
        ? { error: messageOf(lookup.error), retry: () => void lookup.refetch() }
        : null,
    clear: () => {
      setStarter(null);

      return setParams({ connected: null, error: null });
    },
  };
};
