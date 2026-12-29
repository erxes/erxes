import { isApiError, messageOf, orpc } from '@erxes/core-contract/client';
import type { NewAppConnection } from '@erxes/core-contract/mcpApps';
import type { AppConnectStep, McpServer } from '@erxes/core-contract/mcpServers';
import { skipToken, useMutation, useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useHandlers } from './useConnectors';

interface Connecting {
  input: NewAppConnection;
  step: Exclude<AppConnectStep, { kind: 'connected' }>;
}

const POPUP = { width: 520, height: 720 };

const POLL_MS = 1500;

/** A sign-in page can cut its tie to this one, so an open popup may look closed: keep asking. */
const CLOSED_POLL_MS = 5000;

/** Opens an app's own sign-in over the middle of this window; null when the browser blocks it. */
const openPopup = (url: string) => {
  const { width, height } = POPUP;
  const left = Math.round(window.screenX + (window.outerWidth - width) / 2);
  const top = Math.round(window.screenY + (window.outerHeight - height) / 2);

  const popup = window.open(
    url,
    'erxes-app-connect',
    `popup=yes,width=${width},height=${height},left=${left},top=${top}`,
  );

  popup?.focus();

  return popup;
};

/**
 * Asks how the sign-in a ticket stands for goes until it is over, and says why it failed. An answer
 * can come after the member gave that ticket up, so `onSaved` is told whose it is.
 */
const useSignInCheck = (
  ticket: string | null,
  isClosed: () => boolean,
  onSaved: (server: McpServer, ticket: string) => void,
) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { completeAppConnect } = orpc.assistant;

  const check = async (input: { ticket: string }) => {
    const result = await completeAppConnect.call(input);

    if (result.status === 'connected') onSaved(result.server, input.ticket);

    return result.status;
  };

  const { data: status, error } = useQuery({
    queryKey: [...completeAppConnect.key(), ticket],
    queryFn: ticket ? () => check({ ticket }) : skipToken,
    gcTime: 0,
    retry: (failures, reason) =>
      failures < 4 && !isApiError(reason, 'INVALID_LINK') && !isApiError(reason, 'NOT_FOUND'),
    refetchIntervalInBackground: true,
    refetchInterval: ({ state }) => {
      if (state.status === 'error' || (state.data && state.data !== 'pending')) return false;

      return isClosed() ? CLOSED_POLL_MS : POLL_MS;
    },
  });

  if (status === 'failed') return t('sign-in-failed', 'Sign-in did not finish. Try again.');

  return error && messageOf(error);
};

/** Connects one app: its questions, then its sign-in in a popup, until the connector is saved. */
export const useAppConnect = ({
  onConnected,
  onFailed,
}: {
  onConnected: (server: McpServer) => void;
  /** Told why an app could not start; left out, a toast says it. */
  onFailed?: (reason: string) => void;
}) => {
  const { onError, refresh } = useHandlers();
  const popup = useRef<Window | null>(null);
  /** The ticket of the sign-in now open: one given up can still end after another began. */
  const active = useRef<string | null>(null);
  const [current, setCurrent] = useState<Connecting | null>(null);

  const start = useMutation(
    orpc.assistant.startAppConnect.mutationOptions({
      // Runs for an attempt given up meanwhile too: its connector is saved all the same.
      onSuccess: ({ kind }) => {
        if (kind === 'connected') void refresh();
      },
    }),
  );

  const open = (url: string) => {
    popup.current = openPopup(url);
  };

  const stop = () => {
    popup.current?.close();
    popup.current = null;
    active.current = null;
    start.reset();
    setCurrent(null);
  };

  const finish = (server: McpServer) => {
    stop();
    onConnected(server);
  };

  const signInProblem = useSignInCheck(
    current?.step.kind === 'oauth' ? current.step.ticket : null,
    () => popup.current?.closed === true,
    (server, ticket) => {
      void refresh();

      if (ticket === active.current) finish(server);
    },
  );

  const connect = (input: NewAppConnection) =>
    start.mutate(input, {
      onSuccess: (step) => {
        if (step.kind === 'connected') {
          finish(step.server);

          return;
        }

        if (step.kind === 'oauth') {
          active.current = step.ticket;
          open(step.url);
        }

        setCurrent({ input, step });
      },
      onError: (error) => {
        // With a step open, the reason shows in it.
        if (current) return;

        if (onFailed) onFailed(messageOf(error));
        else onError(error);
      },
    });

  return {
    current,
    connect,
    open,
    stop,
    /** The app being connected, while core answers. */
    connecting: start.isPending ? start.variables.slug : null,
    /** Why the open step can't go on. */
    problem: start.error ? messageOf(start.error) : signInProblem,
  };
};

export type AppConnectFlow = ReturnType<typeof useAppConnect>;

/** `useAppConnect` as the settings pages use it: a toast names the app once it is connected. */
export const useSettingsAppConnect = (onConnected?: () => void) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { toast } = useHandlers();

  return useAppConnect({
    onConnected: ({ name }) => {
      onConnected?.();
      toast({
        variant: 'success',
        title: t('app-connected', '{{name}} is connected', { name }),
      });
    },
  });
};
