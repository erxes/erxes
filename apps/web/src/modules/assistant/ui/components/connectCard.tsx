import type { IntegrationScope } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconCircleCheck, IconLock, IconPlugConnected } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { stored } from 'erxes-ui';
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
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });

  return (
    <div className="a2-card flex min-w-72 flex-1 flex-col gap-3.5 p-5">
      <div className="flex min-w-0 items-center justify-between gap-2.5 border-b border-(--a2-border) pb-3.5 text-sm font-semibold text-(--a2-ink)">
        <div className="flex min-w-0 items-center gap-2.5">
          {mark ?? (
            <span className="grid size-8.5 shrink-0 place-items-center rounded-xl border border-(--a2-border) bg-(--a2-surface-raised)">
              <IconPlugConnected aria-hidden className="size-4 text-(--a2-accent-ink)" />
            </span>
          )}
          <span className="truncate tracking-tight">{title}</span>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-(--a2-border) bg-(--a2-surface-sunk) px-2.5 py-0.5 font-mono text-3xs font-medium text-(--a2-ink-muted)">
          <IconLock aria-hidden className="size-3 text-(--a2-good-ink)" />
          {t('vault', 'Vault')}
        </span>
      </div>
      {children}
    </div>
  );
};

export const ConnectedRow = ({ onAgain }: { onAgain?: () => void }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });

  return (
    <div className="flex items-center gap-2 rounded-xl border border-(--a2-good-border) bg-(--a2-good-soft) px-3 py-2 text-sm font-medium text-(--a2-good-ink)">
      <IconCircleCheck aria-hidden className="size-4 shrink-0" />
      <span className="flex-1">{t('connected', 'Connected')}</span>
      {onAgain && (
        <button type="button" className="a2-btn a2-btn-borderless a2-btn-sm" onClick={onAgain}>
          {t('add-another', 'Add another')}
        </button>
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
    <div
      role="alert"
      className="flex items-center gap-2 rounded-xl border border-(--a2-bad-border) bg-(--a2-bad-soft) px-3 py-2"
    >
      <p className="flex-1 text-xs font-medium text-(--a2-bad-ink)">{text}</p>
      {onRetry && (
        <button type="button" className="a2-btn a2-btn-default a2-btn-sm" onClick={onRetry}>
          {t('retry')}
        </button>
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

/** What a sign-in that left the page brought this card; an app signs in without leaving it. */
export const useSignInReturn = (
  kind: Connected['kind'],
  target: string | undefined,
  live: boolean,
  card: string,
) => {
  const [params, setParams] = useQueryStates({ connected: parseAsString, error: parseAsString });
  const [starter, setStarter] = useAtom(signInCardState);
  const mine = live && starter === card;
  const leaves = kind !== 'app';
  const id = leaves && (mine || (live && !starter && target)) ? params.connected : null;
  const isMcp = kind === 'mcp';

  const servers = useQuery(
    orpc.assistant.mcpServers.queryOptions({ input: {}, enabled: Boolean(id) && isMcp }),
  );

  const connections = useQuery(
    orpc.integrations.connections.queryOptions({
      input: {},
      enabled: Boolean(id) && !isMcp,
    }),
  );

  const lookup = isMcp ? servers : connections;

  const server = servers.data?.data.find((row) => row.id === id && (!target || row.url === target));

  const connection = connections.data?.data.find((row) => row.id === id && row.key === target);

  const claimed: Connected | null = server
    ? mcpConnected(server)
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
