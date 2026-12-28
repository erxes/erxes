import type { IntegrationScope } from '@erxes/core-contract';
import { IconLogin2, IconSparkles } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { ConnectorIcon } from '~/modules/assistant/ConnectorIcon';
import { useCan } from '~/modules/auth/session';
import {
  useAppCatalog,
  useConnectApp,
  useConnectors,
} from '~/modules/settings/assistant/connectors/useConnectors';
import { ConnectionScopePicker } from '~/modules/settings/vault/ConnectionScope';
import {
  ConnectCard,
  ConnectedRow,
  type ConnectProps,
  Problem,
  useRememberSignIn,
  useReturnTo,
} from './connectCard';

const AppSignIn = ({ card, app, title, scope: wanted, onAsk }: ConnectProps & AppTarget) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });

  const open: IntegrationScope[] = useCan()('assistant.manage')
    ? ['personal', 'org']
    : ['personal'];

  const [scope, setScope] = useState<IntegrationScope>(
    wanted && open.includes(wanted) ? wanted : 'personal',
  );

  const [problem, setProblem] = useState<string | null>(null);
  const returnTo = useReturnTo();
  const rememberSignIn = useRememberSignIn();

  const connect = useConnectApp(scope, {
    onStart: () => rememberSignIn(card),
    onFailed: setProblem,
  });

  return (
    <>
      <ConnectionScopePicker
        open={open}
        scope={scope}
        onChange={(next) => {
          setScope(next);
          setProblem(null);
        }}
      />
      <Problem text={problem}>
        <Button size="sm" variant="ghost" onClick={() => problem && onAsk(title, problem)}>
          <IconSparkles />
          {t('ask', 'Ask assistant')}
        </Button>
      </Problem>
      <Button
        size="sm"
        className="self-end"
        disabled={connect.isPending}
        onClick={() => {
          setProblem(null);
          connect.mutate({ app, returnTo });
        }}
      >
        <IconLogin2 />
        {t('sign-in', 'Sign in')}
      </Button>
    </>
  );
};

interface AppTarget {
  app: string;
  title: string;
}

/** One app such as Gmail: the member signs in to it right from the answer. */
export const ConnectApp = (props: ConnectProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const servers = useConnectors();
  const catalog = useAppCatalog();
  const { target, live, returned, scope } = props;

  const app = [...(servers.data?.popularApps ?? []), ...(catalog.data?.data ?? [])].find(
    ({ slug }) => slug === target,
  );

  const title = app?.name ?? props.label ?? target ?? t('app', 'App');

  const connected = servers.data?.data.some(
    (server) =>
      server.status === 'active' &&
      (!scope || server.scope === scope) &&
      server.apps.some(({ slug }) => slug === target),
  );

  return (
    <ConnectCard
      title={title}
      mark={<ConnectorIcon iconUrl={app?.iconUrl} name={title} size="md" />}
    >
      <QueryState query={servers} className="p-2">
        {() =>
          returned.done || connected ? (
            <ConnectedRow />
          ) : (
            <>
              <Problem text={returned.error} onRetry={returned.retry} />
              {live && target ? (
                <AppSignIn {...props} app={target} title={title} />
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t('not-connected', 'Not connected')}
                </p>
              )}
            </>
          )
        }
      </QueryState>
    </ConnectCard>
  );
};
