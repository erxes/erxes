import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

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

export const useSignIn = () => {
  const { onError } = useHandlers();

  return useMutation(
    orpc.assistant.authorizeMcpServer.mutationOptions({
      onSuccess: ({ url }) => window.location.assign(url),
      onError,
    }),
  );
};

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

export const useUpdateConnector = (onDone?: () => void) => {
  const { onError, refresh } = useHandlers();

  return useMutation(
    orpc.assistant.updateMcpServer.mutationOptions({
      onSuccess: async () => {
        onDone?.();
        await refresh();
      },
      onError,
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

export const useAddConnector = (onAdded: (server: { id: string; auth: string }) => void) => {
  const { onError, refresh } = useHandlers();

  return useMutation(
    orpc.assistant.addMcpServer.mutationOptions({
      onSuccess: async (server) => {
        onAdded(server);
        await refresh();
      },
      onError,
    }),
  );
};

export const useProbe = () => {
  const { onError } = useHandlers();

  return useMutation(orpc.assistant.probeMcpServer.mutationOptions({ onError }));
};
