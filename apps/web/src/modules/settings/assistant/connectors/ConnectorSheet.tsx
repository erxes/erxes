import type { IntegrationScope } from '@erxes/core-contract';
import type { McpProbe, McpServer } from '@erxes/core-contract/mcpServers';
import { IconCircleCheck, IconInfoCircle, IconLoader2, IconLogin2 } from '@tabler/icons-react';
import { Input, Label, useToast } from 'erxes-ui';
import { type SubmitEvent, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FormSheet } from '~/components/FormSheet';
import {
  type AuthDraft,
  AuthFields,
  authKindOf,
  credentialsOf,
  emptyAuth,
  ProbedAuthFields,
} from './AuthFields';
import { hostOf } from './hostOf';
import { useAddConnector, useProbe, useSignIn, useUpdateConnector } from './useConnectors';

export const Found = ({ probe }: { probe: McpProbe }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const ownApp = probe.oauth !== null && !probe.oauth.ready;
  const Icon = ownApp ? IconInfoCircle : probe.auth === 'oauth' ? IconLogin2 : IconCircleCheck;

  const keyed =
    probe.authMethods.length === 1
      ? t('found-bearer', 'Needs a bearer token')
      : t('found-key', 'Needs a token or headers');

  const signIn = ownApp
    ? (probe.oauth?.refused ?? t('found-own-app', 'Sign-in needs your own app'))
    : t('found-oauth', 'Signs in with {{host}}', {
        host: hostOf(probe.oauth?.issuer ?? probe.url),
      });

  const text =
    probe.auth === 'none'
      ? t('found-open', '{{count}} tools, no sign-in', { count: probe.tools.length })
      : probe.oauth
        ? signIn
        : keyed;

  return (
    <p className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      {text}
    </p>
  );
};

type Probe = ReturnType<typeof useProbe>;

export const UrlField = ({
  id,
  url,
  onChange,
  probe,
}: {
  id: string;
  url: string;
  onChange: (url: string) => void;
  probe: Probe;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const error = probe.error(url);
  const status = `${id}-status`;

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t('url', 'Server URL')}</Label>
      <Input
        id={id}
        type="url"
        inputMode="url"
        placeholder="https://mcp.example.com/mcp"
        value={url}
        aria-invalid={Boolean(error)}
        aria-describedby={status}
        onPaste={probe.pasted}
        onChange={(event) => {
          onChange(event.target.value);
          probe.typed(event.target.value);
        }}
      />
      <div id={status} aria-live="polite">
        {probe.checking(url) && (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <IconLoader2 aria-hidden className="size-3.5 animate-spin" />
            {t('checking', 'Checking server…')}
          </p>
        )}
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    </div>
  );
};

interface AddProps {
  scope: IntegrationScope;
  /** The page a sign-in comes back to, when it isn't Connectors. */
  returnTo?: string;
  onClose: () => void;
}

const useAddFlow = ({ scope, returnTo, onClose }: AddProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { toast } = useToast();
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [auth, setAuth] = useState<AuthDraft>(() => emptyAuth('none'));
  const probe = useProbe((result) => setAuth(emptyAuth(result.auth)));
  const signIn = useSignIn();
  const found = probe.data?.url === url.trim() ? probe.data : null;

  const add = useAddConnector((server) => {
    if (server.auth === 'oauth') {
      return signIn.mutate({ id: server.id, returnTo }, { onError: onClose });
    }

    toast({ title: t('connected', 'Connected') });
    onClose();
  });

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!found) {
      if (url.trim() && !probe.checking(url)) probe.run(url.trim());

      return;
    }

    add.mutate({
      url: found.url,
      scope,
      auth: auth.auth,
      ...(name.trim() ? { name: name.trim() } : {}),
      ...credentialsOf(auth),
    });
  };

  const label = !found ? 'continue' : auth.auth === 'oauth' ? 'sign-in' : 'connect';

  return {
    fields: { url, setUrl, name, setName, auth, setAuth },
    probe,
    found,
    submit,
    submitLabel: t(
      label,
      { continue: 'Continue', 'sign-in': 'Sign in', connect: 'Connect' }[label],
    ),
    pending: probe.checking(url) || add.isPending || signIn.isPending,
  };
};

export const AddConnectorSheet = (props: AddProps) => {
  const { scope, onClose } = props;
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const ids = { url: useId(), name: useId() };
  const flow = useAddFlow(props);
  const { url, setUrl, name, setName, auth, setAuth } = flow.fields;
  const { found } = flow;

  return (
    <FormSheet
      open
      onOpenChange={(next) => !next && onClose()}
      title={scope === 'org' ? t('share', 'Share a custom MCP') : t('add', 'Add a custom MCP')}
      description={
        scope === 'org'
          ? t(
              'share-help',
              'Everyone’s assistant acts through the account you sign in with, so use a company account.',
            )
          : t('add-help', 'Only your assistant can use it.')
      }
      onSubmit={flow.submit}
      submitLabel={flow.submitLabel}
      submitting={flow.pending}
    >
      <UrlField id={ids.url} url={url} onChange={setUrl} probe={flow.probe} />
      {found && (
        <>
          <Found probe={found} />
          <div className="space-y-1.5">
            <Label htmlFor={ids.name}>{t('name', 'Name')}</Label>
            <Input
              id={ids.name}
              placeholder={found.serverName ?? hostOf(url)}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <ProbedAuthFields probe={found} draft={auth} onChange={setAuth} />
        </>
      )}
    </FormSheet>
  );
};

export const EditConnectorSheet = ({
  server,
  onClose,
}: {
  server: McpServer;
  onClose: () => void;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const ids = { url: useId(), name: useId() };
  const saved = authKindOf(server);
  const clientId = server.clientId ?? '';
  const [url, setUrl] = useState(server.url);
  const [name, setName] = useState(server.name);
  const [auth, setAuth] = useState<AuthDraft>(() => emptyAuth(saved, clientId));
  const probe = useProbe((result) => setAuth(emptyAuth(result.auth, clientId)));
  const update = useUpdateConnector(onClose);
  const moved = url.trim() !== server.url;
  const reprobed = moved && probe.data?.url === url.trim() ? probe.data : null;

  const changeUrl = (next: string) => {
    setUrl(next);

    if (next.trim() === server.url) setAuth(emptyAuth(saved, clientId));
  };

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (moved && !reprobed) {
      if (url.trim() && !probe.checking(url)) probe.run(url.trim());

      return;
    }

    const { clientId: nextClient, ...credentials } = credentialsOf(auth);
    const newClient = nextClient && nextClient !== server.clientId;

    update.mutate({
      id: server.id,
      ...(name.trim() && name.trim() !== server.name ? { name: name.trim() } : {}),
      ...(moved ? { url: url.trim() } : {}),
      ...(auth.auth !== saved ? { auth: auth.auth } : {}),
      ...credentials,
      ...(newClient || (nextClient && credentials.clientSecret) ? { clientId: nextClient } : {}),
    });
  };

  return (
    <FormSheet
      open
      onOpenChange={(next) => !next && onClose()}
      title={t('edit', 'Edit connector')}
      onSubmit={submit}
      submitting={update.isPending || probe.checking(url)}
    >
      <div className="space-y-1.5">
        <Label htmlFor={ids.name}>{t('name', 'Name')}</Label>
        <Input id={ids.name} value={name} onChange={(event) => setName(event.target.value)} />
      </div>
      <UrlField id={ids.url} url={url} onChange={changeUrl} probe={probe} />
      {reprobed && <Found probe={reprobed} />}
      {(!moved || reprobed) && (
        <AuthFields
          methods={reprobed ? reprobed.authMethods : [saved]}
          draft={auth}
          onChange={setAuth}
          keep={auth.auth === saved}
          ready={
            reprobed ? Boolean(reprobed.oauth?.ready) : server.dynamicClient || !server.clientId
          }
          serverApp={reprobed ? Boolean(reprobed.oauth?.serverApp) : server.serverApp}
          callbackUrl={reprobed?.callbackUrl ?? null}
        />
      )}
    </FormSheet>
  );
};
