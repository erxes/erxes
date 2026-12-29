import type { IntegrationScope } from '@erxes/core-contract';
import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconPlugConnected, IconSparkles } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { ConnectorIcon } from '~/modules/assistant/ConnectorIcon';
import { useCan } from '~/modules/auth/session';
import { AppConnect } from '~/modules/settings/assistant/connectors/AppConnect';
import { useAppConnect } from '~/modules/settings/assistant/connectors/useAppConnect';
import {
  useAppCatalog,
  useConnectors,
} from '~/modules/settings/assistant/connectors/useConnectors';
import { ConnectionScopePicker } from '~/modules/settings/vault/ConnectionScope';
import { ConnectCard, ConnectedRow, type ConnectProps, Problem } from './connectCard';

const AppSignIn = ({ app, title, own, scope: wanted, onDone, onAsk }: ConnectProps & AppTarget) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });

  const open: IntegrationScope[] = useCan()('assistant.manage')
    ? ['personal', 'org']
    : ['personal'];

  const [scope, setScope] = useState<IntegrationScope>(
    wanted && open.includes(wanted) ? wanted : 'personal',
  );

  const [problem, setProblem] = useState<string | null>(null);

  const flow = useAppConnect({
    onConnected: ({ name }) => onDone({ kind: 'app', id: app, name }),
    onFailed: setProblem,
  });

  const connect = () => {
    const [expired, ...others] = own.filter(
      (server) => server.scope === scope && server.status === 'needs_auth',
    );

    setProblem(null);
    flow.connect({
      slug: app,
      scope,
      // Of several, only the connectors page can tell which one the member means.
      ...(expired && !others.length ? { name: expired.name, reconnectId: expired.id } : {}),
    });
  };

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
      <Button size="sm" className="self-end" disabled={flow.connecting !== null} onClick={connect}>
        <IconPlugConnected />
        {t('connect', 'Connect')}
      </Button>
      <AppConnect flow={flow} />
    </>
  );
};

interface AppTarget {
  app: string;
  title: string;
  /** The connectors of this app the member sees. */
  own: McpServer[];
}

/** One app such as Gmail: the member connects it right from the answer. */
export const ConnectApp = (props: ConnectProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const servers = useConnectors();
  const catalog = useAppCatalog();
  const { target, live, scope } = props;

  const app = [...(servers.data?.popularApps ?? []), ...(catalog.data?.data ?? [])].find(
    ({ slug }) => slug === target,
  );

  const title = app?.name ?? props.label ?? target ?? t('app', 'App');

  const own = (servers.data?.data ?? []).filter(
    ({ transport, apps }) => transport === 'vault' && apps.some(({ slug }) => slug === target),
  );

  const connected = own.some(
    (server) => server.status === 'active' && (!scope || server.scope === scope),
  );

  return (
    <ConnectCard
      title={title}
      mark={<ConnectorIcon iconUrl={app?.iconUrl} name={title} size="md" />}
    >
      <QueryState query={servers} className="p-2">
        {() =>
          connected ? (
            <ConnectedRow />
          ) : live && target ? (
            <AppSignIn {...props} app={target} title={title} own={own} />
          ) : (
            <p className="text-xs text-muted-foreground">{t('not-connected', 'Not connected')}</p>
          )
        }
      </QueryState>
    </ConnectCard>
  );
};
