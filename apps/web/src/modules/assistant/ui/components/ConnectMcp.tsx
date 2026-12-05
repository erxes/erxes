import type { IntegrationScope } from '@erxes/core-contract';
import { IconLoader2, IconLogin2, IconPlugConnected } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { type SubmitEvent, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCan } from '~/modules/auth/session';
import {
  type AuthDraft,
  AuthFields,
  credentialsOf,
  emptyAuth,
} from '~/modules/settings/assistant/connectors/AuthFields';
import { Found, UrlField } from '~/modules/settings/assistant/connectors/ConnectorSheet';
import {
  useAddConnector,
  useConnectors,
  useProbe,
  useSignIn,
} from '~/modules/settings/assistant/connectors/useConnectors';
import { ConnectionScopePicker } from '~/modules/settings/vault/ConnectionScope';
import {
  ConnectCard,
  type Connected,
  ConnectedRow,
  type ConnectProps,
  mcpConnected,
  Problem,
  useReturnTo,
} from './connectCard';

const hostOf = (url: string) => URL.parse(url)?.host ?? url;

const useMcpForm = ({ target, label, scope: wanted, onDone }: ConnectProps) => {
  const returnTo = useReturnTo();
  const manages = useCan()('assistant.manage');
  const open: IntegrationScope[] = manages ? ['personal', 'org'] : ['personal'];

  const [scope, setScope] = useState<IntegrationScope>(
    wanted && open.includes(wanted) ? wanted : 'personal',
  );

  const [url, setUrl] = useState(target ?? '');
  const [auth, setAuth] = useState<AuthDraft>(() => emptyAuth('none'));
  const [done, setDone] = useState<Connected | null>(null);
  const probe = useProbe((result) => setAuth(emptyAuth(result.auth)));
  const signIn = useSignIn();
  const found = probe.data?.url === url.trim() ? probe.data : null;

  const add = useAddConnector((server) => {
    if (server.auth === 'oauth') return signIn.mutate({ id: server.id, returnTo });

    setAuth(emptyAuth(server.auth));
    setDone(mcpConnected(server));
    onDone(mcpConnected(server));
  });

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!found) return url.trim() && probe.run(url.trim());

    add.mutate({
      url: found.url,
      scope,
      auth: auth.auth,
      ...(label ? { name: label } : {}),
      ...credentialsOf(auth),
    });
  };

  return {
    fields: { url, setUrl, scope, setScope, open, auth, setAuth },
    probe,
    found,
    done,
    submit,
    pending: probe.checking(url) || add.isPending || signIn.isPending,
  };
};

const McpForm = (props: ConnectProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const id = useId();
  const form = useMcpForm(props);
  const probed = useRef(false);
  const { url, setUrl, scope, setScope, open, auth, setAuth } = form.fields;
  const { found, probe } = form;

  useEffect(() => {
    if (probed.current || !props.target) return;

    probed.current = true;
    probe.run(props.target);
  });

  if (form.done) return <ConnectedRow />;

  return (
    <form className="flex flex-col gap-3" onSubmit={form.submit}>
      {props.target ? (
        <>
          {probe.checking(url) && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <IconLoader2 aria-hidden className="size-3.5 animate-spin" />
              {t('checking', 'Checking…')}
            </p>
          )}
          <Problem text={probe.error(url)} />
        </>
      ) : (
        <UrlField id={id} url={url} onChange={setUrl} probe={probe} />
      )}
      {found && (
        <>
          <Found probe={found} />
          <ConnectionScopePicker open={open} scope={scope} onChange={setScope} />
          <AuthFields
            methods={found.authMethods}
            draft={auth}
            onChange={setAuth}
            keep={false}
            registers={Boolean(found.oauth?.dynamicRegistration)}
            serverApp={Boolean(found.oauth?.serverApp)}
            callbackUrl={found.callbackUrl}
          />
          <Button type="submit" size="sm" className="self-end" disabled={form.pending}>
            {auth.auth === 'oauth' ? <IconLogin2 /> : <IconPlugConnected />}
            {auth.auth === 'oauth' ? t('sign-in', 'Sign in') : t('connect', 'Connect')}
          </Button>
        </>
      )}
    </form>
  );
};

export const ConnectMcp = (props: ConnectProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const servers = useConnectors();
  const [again, setAgain] = useState(false);
  const list = servers.data?.data;
  const { target, live, returned } = props;
  const existing = list?.find((server) => server.url === target && server.status === 'active');
  const title = props.label ?? (target ? hostOf(target) : t('mcp', 'MCP server'));

  if (returned.done || (existing && !again)) {
    return (
      <ConnectCard title={title}>
        <ConnectedRow onAgain={live && !returned.done ? () => setAgain(true) : undefined} />
      </ConnectCard>
    );
  }

  return (
    <ConnectCard title={title}>
      <Problem text={returned.error} />
      {live ? (
        <McpForm {...props} />
      ) : (
        <p className="text-xs text-muted-foreground">{t('not-connected', 'Not connected')}</p>
      )}
    </ConnectCard>
  );
};
