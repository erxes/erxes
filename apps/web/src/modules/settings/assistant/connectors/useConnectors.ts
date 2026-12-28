import type { IntegrationScope } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import type { McpProbe, McpServer } from '@erxes/core-contract/mcpServers';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from 'erxes-ui';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import { useAppliedTheme } from '~/modules/app/ThemeEffect';

export const useConnectors = () => useQuery(orpc.assistant.mcpServers.queryOptions({ input: {} }));

const useHandlers = () => {
  const { toast } = useToast();
  const client = useQueryClient();

  return {
    onError: (error: unknown) => toast({ variant: 'destructive', title: messageOf(error) }),
    refresh: () => client.invalidateQueries({ queryKey: orpc.assistant.mcpServers.key() }),
    toast,
  };
};

const told = (onFailed: (reason: string) => void) => (error: unknown) => onFailed(messageOf(error));

export const useSignIn = (onFailed?: (reason: string) => void) => {
  const { onError } = useHandlers();

  return useMutation(
    orpc.assistant.authorizeMcpServer.mutationOptions({
      onSuccess: ({ url }) => window.location.assign(url),
      onError: onFailed ? told(onFailed) : onError,
    }),
  );
};

export const useAppCatalog = () =>
  useQuery(orpc.assistant.mcpApps.queryOptions({ input: {}, staleTime: Infinity }));

/** The connectors that carry apps such as Gmail, not an MCP server the member added by address. */
export const appServers = (servers: McpServer[], appsUrl: string) =>
  servers.filter(({ url, auth }) => url === appsUrl && auth === 'oauth');

/** An app sign-in the member started and left: it holds no app yet. */
export const isUnfinished = ({ status, apps }: McpServer) =>
  status === 'needs_auth' && !apps.length;

interface AppSignIn {
  app: string;
  /** The connector to sign in again; left out, the one that has the app, any, or a new one. */
  serverId?: string;
  returnTo?: string;
}

/** Sends the member to sign in to one app, for themselves or the organisation. */
export const useConnectApp = (
  scope: IntegrationScope,
  { onFailed, onStart }: { onFailed?: (reason: string) => void; onStart?: () => void } = {},
) => {
  const theme = useAppliedTheme();
  const client = useQueryClient();
  const { onError, refresh } = useHandlers();

  const serverFor = async (app: string) => {
    const { data, appsUrl } = await client.query(
      orpc.assistant.mcpServers.queryOptions({ input: {} }),
    );

    const held = appServers(data, appsUrl).filter((server) => server.scope === scope);

    const server =
      held.find(({ apps }) => apps.some(({ slug }) => slug === app)) ??
      held[0] ??
      (await orpc.assistant.addMcpServer.call({ url: appsUrl, scope, auth: 'oauth' }));

    return server.id;
  };

  return useMutation({
    mutationFn: async ({ app, serverId, returnTo }: AppSignIn) =>
      orpc.assistant.authorizeMcpServer.call({
        id: serverId ?? (await serverFor(app)),
        openApp: app,
        theme,
        returnTo: returnTo ?? `${paths.settings.assistantConnectors}?app=${app}`,
      }),
    onSuccess: ({ url }) => {
      onStart?.();
      window.location.assign(url);
    },
    onError: onFailed ? told(onFailed) : onError,
    onSettled: refresh,
  });
};

/** Reads a connector again, and says how many of what its row lists it found. */
export const useSyncConnector = (lists: 'apps' | 'tools') => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { onError, refresh, toast } = useHandlers();

  return useMutation(
    orpc.assistant.syncMcpServer.mutationOptions({
      onSuccess: async (server) => {
        toast({
          title:
            lists === 'apps'
              ? t('synced-apps', '{{count}} apps', { count: server.apps.length })
              : t('synced', '{{count}} tools', { count: server.tools.length }),
        });
        await refresh();
      },
      onError: async (error) => {
        onError(error);
        await refresh();
      },
    }),
  );
};

export const useUpdateConnector = (
  onDone?: (server: McpServer) => void,
  onFailed?: (reason: string) => void,
) => {
  const { onError, refresh } = useHandlers();

  return useMutation(
    orpc.assistant.updateMcpServer.mutationOptions({
      onSuccess: async (server) => {
        onDone?.(server);
        await refresh();
      },
      onError: onFailed ? told(onFailed) : onError,
    }),
  );
};

export const useRemoveConnector = () => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { onError, refresh, toast } = useHandlers();

  return useMutation(
    orpc.assistant.removeMcpServer.mutationOptions({
      onSuccess: async () => {
        toast({ title: t('removed', 'Connector removed') });
        await refresh();
      },
      onError,
    }),
  );
};

export const useAddConnector = (
  onAdded: (server: McpServer) => void,
  onFailed?: (reason: string) => void,
) => {
  const { onError, refresh } = useHandlers();

  return useMutation(
    orpc.assistant.addMcpServer.mutationOptions({
      onSuccess: async (server) => {
        onAdded(server);
        await refresh();
      },
      onError: onFailed ? told(onFailed) : onError,
    }),
  );
};

const TYPING_PAUSE_MS = 350;

const isServerUrl = (value: string) => {
  try {
    const url = new URL(value);

    return (
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      (/[.:]/.test(url.host) || url.hostname === 'localhost')
    );
  } catch {
    return false;
  }
};

export const useProbe = (onFound: (probe: McpProbe) => void) => {
  const probe = useMutation(orpc.assistant.probeMcpServer.mutationOptions());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef('');
  const pasted = useRef(false);

  useEffect(() => () => clearTimeout(timer.current), []);

  const run = (url: string) => {
    clearTimeout(timer.current);
    latest.current = url;
    probe.mutate(
      { url },
      {
        onSuccess: (result) => {
          if (result.url === latest.current) onFound(result);
        },
      },
    );
  };

  const typed = (value: string) => {
    const url = value.trim();
    const delay = pasted.current ? 0 : TYPING_PAUSE_MS;

    pasted.current = false;
    latest.current = url;
    clearTimeout(timer.current);

    if (isServerUrl(url)) timer.current = setTimeout(() => run(url), delay);
  };

  const stop = () => {
    clearTimeout(timer.current);
    latest.current = '';
    probe.reset();
  };

  const at = (url: string) => (probe.variables?.url === url.trim() ? probe : null);

  return {
    data: probe.data,
    run,
    typed,
    pasted: () => {
      pasted.current = true;
    },
    stop,
    checking: (url: string) => Boolean(at(url)?.isPending),
    error: (url: string) => {
      const failed = at(url)?.error;

      return failed ? messageOf(failed) : null;
    },
  };
};
