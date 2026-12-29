import { messageOf, orpc } from '@erxes/core-contract/client';
import type { McpProbe, McpServer } from '@erxes/core-contract/mcpServers';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from 'erxes-ui';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

/** The connectors the member reaches; `enabled` is off for one who may not use the assistant. */
export const useConnectors = (enabled = true) =>
  useQuery(orpc.assistant.mcpServers.queryOptions({ input: {}, enabled }));

export const useHandlers = () => {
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

export const useAppCatalog = (enabled = true) =>
  useQuery(orpc.assistant.mcpApps.queryOptions({ input: {}, staleTime: 60_000, enabled }));

/** Reads a connector's tools again, and says how many it found. */
export const useSyncConnector = () => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { onError, refresh, toast } = useHandlers();

  return useMutation(
    orpc.assistant.syncMcpServer.mutationOptions({
      onSuccess: async (server) => {
        toast({ title: t('synced', '{{count}} tools', { count: server.tools.length }) });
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

export const useRemoveConnector = (removed: string) => {
  const { onError, refresh, toast } = useHandlers();

  return useMutation(
    orpc.assistant.removeMcpServer.mutationOptions({
      onSuccess: async () => {
        toast({ title: removed });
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
