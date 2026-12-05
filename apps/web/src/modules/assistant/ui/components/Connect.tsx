import { ConnectApi } from '@erxes/assistant-catalog';
import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useUiHost } from '../host';
import { type Connected, type Returned, useSignInReturn } from './connectCard';
import { ConnectIntegration } from './ConnectIntegration';
import { ConnectMcp } from './ConnectMcp';

export const Connect = createComponentImplementation(ConnectApi, ({ props, context }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const host = useUiHost();
  const target = props.target?.trim() || undefined;
  const back = useSignInReturn(props.kind, target, host.live);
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
    target,
    label: props.label?.trim() || undefined,
    scope: props.scope,
    live: host.live,
    returned,
    onDone: send,
  };

  return props.kind === 'mcp' ? <ConnectMcp {...shared} /> : <ConnectIntegration {...shared} />;
});
