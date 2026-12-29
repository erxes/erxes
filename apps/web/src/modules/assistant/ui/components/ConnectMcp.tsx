import type { IntegrationScope } from '@erxes/core-contract';
import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconLoader2, IconLogin2, IconPlugConnected, IconSparkles } from '@tabler/icons-react';
import { type SubmitEvent, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { ConnectorIcon } from '~/modules/assistant/ConnectorIcon';
import { useCan } from '~/modules/auth/session';
import {
  type AuthDraft,
  authKindOf,
  ProbedAuthFields,
  credentialsOf,
  emptyAuth,
} from '~/modules/settings/assistant/connectors/AuthFields';
import { Found, UrlField } from '~/modules/settings/assistant/connectors/ConnectorSheet';
import { hostOf } from '~/modules/settings/assistant/connectors/hostOf';
import {
  useAddConnector,
  useConnectors,
  useProbe,
  useSignIn,
  useUpdateConnector,
} from '~/modules/settings/assistant/connectors/useConnectors';
import { ConnectorScopePicker } from './ConnectorScopePicker';
import {
  ConnectCard,
  type Connected,
  ConnectedRow,
  type ConnectProps,
  mcpConnected,
  Problem,
  useRememberSignIn,
  useReturnTo,
} from './connectCard';

interface FoundIcon {
  url: string;
  iconUrl: string | null;
}

type FormProps = ConnectProps & {
  title: string;
  list: McpServer[];
  onFound: (found: FoundIcon | null) => void;
};

const useProblem = () => {
  const [problem, setProblem] = useState<string | null>(null);
  const edits = useRef(0);
  const sent = useRef(0);

  return {
    problem,
    edited: () => {
      edits.current += 1;
      setProblem(null);
    },
    sending: () => {
      sent.current = edits.current;
      setProblem(null);
    },
    failed: (reason: string) => {
      if (sent.current === edits.current) setProblem(reason);
    },
  };
};

const useMcpForm = (props: FormProps) => {
  const { card, target, label, title, scope: wanted, onDone, onAsk, list, onFound } = props;
  const returnTo = useReturnTo();
  const manages = useCan()('assistant.manage');
  const open: IntegrationScope[] = manages ? ['personal', 'org'] : ['personal'];

  const [scope, setScopeState] = useState<IntegrationScope>(
    wanted && open.includes(wanted) ? wanted : 'personal',
  );

  const [url, setUrlState] = useState(target ?? '');

  const [auth, setAuthState] = useState<AuthDraft>(() => emptyAuth('none'));
  const [done, setDone] = useState<Connected | null>(null);
  const { problem, edited, sending, failed } = useProblem();

  const setUrl = (next: string) => {
    setUrlState(next);
    edited();
    onFound(null);
  };

  const setScope = (next: IntegrationScope) => {
    setScopeState(next);
    edited();
  };

  const setAuth = (next: AuthDraft) => {
    setAuthState(next);
    edited();
  };

  const probe = useProbe((result) => {
    setAuth(emptyAuth(result.auth));
    onFound({ url: result.url, iconUrl: result.iconUrl });
  });

  const signIn = useSignIn(failed);
  const rememberSignIn = useRememberSignIn();
  const found = probe.data?.url === url.trim() ? probe.data : null;

  const authorize = (id: string) => {
    rememberSignIn(card);
    signIn.mutate({ id, returnTo });
  };

  const add = useAddConnector((server) => {
    if (server.auth === 'oauth') return authorize(server.id);

    setAuth(emptyAuth(authKindOf(server)));
    setDone(mcpConnected(server));
    onDone(mcpConnected(server));
  }, failed);

  const saveApp = useUpdateConnector((server) => authorize(server.id), failed);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!found) return url.trim() && probe.run(url.trim());

    sending();

    const waiting = list.find(
      (server) =>
        server.url === found.url &&
        server.scope === scope &&
        server.auth === 'oauth' &&
        server.status === 'needs_auth',
    );

    if (auth.auth === 'oauth' && waiting) {
      const app = credentialsOf(auth);

      return app.clientId ? saveApp.mutate({ id: waiting.id, ...app }) : authorize(waiting.id);
    }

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
    problem,
    ask: () => problem && onAsk(title, problem),
    submit,
    pending: probe.checking(url) || add.isPending || saveApp.isPending || signIn.isPending,
  };
};

const McpForm = (props: FormProps) => {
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
    <form className="a2-connect-form flex flex-col gap-3" onSubmit={form.submit}>
      {props.target ? (
        <>
          {probe.checking(url) && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <IconLoader2 aria-hidden className="size-3.5 animate-spin" />
              {t('checking', 'Checking…')}
            </p>
          )}
          <Problem text={probe.error(url)} onRetry={() => probe.run(url)} />
        </>
      ) : (
        <UrlField id={id} url={url} onChange={setUrl} probe={probe} />
      )}
      {found && (
        <>
          <Found probe={found} />
          <ConnectorScopePicker open={open} scope={scope} onChange={setScope} />
          <ProbedAuthFields probe={found} draft={auth} onChange={setAuth} />
          <Problem text={form.problem}>
            <button type="button" className="a2-btn a2-btn-borderless a2-btn-sm" onClick={form.ask}>
              <IconSparkles aria-hidden className="size-3.5" />
              {t('ask', 'Ask assistant')}
            </button>
          </Problem>
          <button
            type="submit"
            className="a2-btn a2-btn-primary a2-btn-sm self-end"
            disabled={form.pending}
          >
            {auth.auth === 'oauth' ? (
              <IconLogin2 aria-hidden className="size-3.5" />
            ) : (
              <IconPlugConnected aria-hidden className="size-3.5" />
            )}
            {auth.auth === 'oauth' ? t('sign-in', 'Sign in') : t('connect', 'Connect')}
          </button>
        </>
      )}
    </form>
  );
};

export const ConnectMcp = (props: ConnectProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const servers = useConnectors();
  const [again, setAgain] = useState(false);
  const [foundIcon, setFoundIcon] = useState<FoundIcon | null>(null);
  const { target, live, returned, scope } = props;
  const title = props.label ?? (target ? hostOf(target) : t('mcp', 'MCP server'));

  const matches = (servers.data?.data ?? []).filter(
    (server) => server.url === target && (!scope || server.scope === scope),
  );

  const connected = matches.find((server) => server.status === 'active');
  const probed = foundIcon && (!target || foundIcon.url === target) ? foundIcon.iconUrl : null;
  const iconUrl = (connected ?? matches[0])?.iconUrl ?? probed;

  return (
    <ConnectCard title={title} mark={<ConnectorIcon iconUrl={iconUrl} name={title} size="md" />}>
      <QueryState query={servers} className="p-2">
        {({ data: list }) => {
          if (returned.done || (connected && !again)) {
            return (
              <ConnectedRow onAgain={live && !returned.done ? () => setAgain(true) : undefined} />
            );
          }

          return (
            <>
              <Problem text={returned.error} onRetry={returned.retry} />
              {live ? (
                <McpForm
                  key={target ?? ''}
                  {...props}
                  title={title}
                  list={list}
                  onFound={setFoundIcon}
                />
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t('not-connected', 'Not connected')}
                </p>
              )}
            </>
          );
        }}
      </QueryState>
    </ConnectCard>
  );
};
