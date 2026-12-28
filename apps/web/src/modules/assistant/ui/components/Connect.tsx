import { ConnectApi } from '@erxes/assistant-catalog';
import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useUiHost } from '../host';
import { type Connected, type Returned, useSignInReturn } from './connectCard';
import { ConnectApp } from './ConnectApp';
import { ConnectIntegration } from './ConnectIntegration';
import { ConnectMcp } from './ConnectMcp';

const CARDS = { integration: ConnectIntegration, app: ConnectApp, mcp: ConnectMcp };

export const Connect = createComponentImplementation(ConnectApi, ({ props, context }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const host = useUiHost();
  const target = props.target?.trim() || undefined;
  const card = `${context.dataContext.surface?.id ?? ''}/${context.componentModel.id}`;
  const back = useSignInReturn(props.kind, target, host.live, card);
  const handled = useRef(false);
  const [returned, setReturned] = useState<Returned>({ done: null, error: null });

  const { press } = host;

  const send = useCallback(
    (connected: Connected) => {
      press(`Connected ${connected.name}`);
      void context.dispatchAction({ event: { name: 'connected', context: { ...connected } } });
    },
    [press, context],
  );

  const ask = useCallback(
    (name: string, reason: string) => {
      press(`Could not connect ${name}: ${reason}`);
      void context.dispatchAction({ event: { name: 'connectFailed', context: {} } });
    },
    [press, context],
  );

  const { claimed, failed, clear } = back;

  useEffect(() => {
    if (handled.current || (!claimed && !failed)) return;

    handled.current = true;
    void clear();

    if (claimed) send(claimed);

    setReturned({
      done: claimed,
      error: claimed ? null : t('failed', 'Sign-in did not finish. Try again.'),
    });
  }, [claimed, failed, clear, send, t]);

  const shared = {
    card,
    target,
    label: props.label?.trim() || undefined,
    scope: props.scope,
    live: host.live,
    returned: back.lookup ? { done: null, ...back.lookup } : returned,
    onDone: send,
    onAsk: ask,
  };

  const Card = CARDS[props.kind];

  return <Card {...shared} />;
});
