import type { IntegrationScope } from '@erxes/core-contract';
import type { McpProbe, McpServer } from '@erxes/core-contract/mcpServers';
import { IconCircleCheck, IconLogin2 } from '@tabler/icons-react';
import { Input, Label, useToast } from 'erxes-ui';
import { type SubmitEvent, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FormSheet } from '~/components/FormSheet';
import { useCan } from '~/modules/auth/session';
import { ConnectionScopePicker } from '~/modules/settings/vault/ConnectionScope';
import { type AuthDraft, AuthFields, credentialsOf, emptyAuth } from './AuthFields';
import { useAddConnector, useProbe, useSignIn, useUpdateConnector } from './useConnectors';

const hostOf = (url: string | null) => {
  try {
    return url ? new URL(url).host : null;
  } catch {
    return null;
  }
};

const Found = ({ probe }: { probe: McpProbe }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const Icon = probe.auth === 'oauth' ? IconLogin2 : IconCircleCheck;

  const text =
    probe.auth === 'none'
      ? t('found-open', '{{count}} tools, no sign-in', { count: probe.tools.length })
      : probe.auth === 'oauth'
        ? t('found-oauth', 'Signs in with {{host}}', {
            host: hostOf(probe.oauth?.issuer ?? null) ?? hostOf(probe.url),
          })
        : t('found-key', 'Needs a token or headers');

  return (
    <p className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      {text}
    </p>
  );
};

const useAddFlow = (onOpenChange: (open: boolean) => void) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { toast } = useToast();
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [scope, setScope] = useState<IntegrationScope>('personal');
  const [auth, setAuth] = useState<AuthDraft>(() => emptyAuth('none'));
  const probe = useProbe();
  const signIn = useSignIn();
  const found = probe.data?.url === url.trim() ? probe.data : null;

  const close = () => {
    setUrl('');
    setName('');
    probe.reset();
    onOpenChange(false);
  };

  const add = useAddConnector((server) => {
    if (server.auth === 'oauth') return signIn.mutate({ id: server.id });

    toast({ title: t('connected', 'Connected') });
    close();
  });

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!found) {
      probe.mutate({ url: url.trim() }, { onSuccess: (result) => setAuth(emptyAuth(result.auth)) });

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
    fields: { url, setUrl, name, setName, scope, setScope, auth, setAuth },
    found,
    close,
    submit,
    submitLabel: t(
      label,
      { continue: 'Continue', 'sign-in': 'Sign in', connect: 'Connect' }[label],
    ),
    pending: probe.isPending || add.isPending || signIn.isPending,
  };
};

export const AddConnectorSheet = ({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const ids = { url: useId(), name: useId() };
  const manages = useCan()('assistant.manage');
  const flow = useAddFlow(onOpenChange);
  const { url, setUrl, name, setName, scope, setScope, auth, setAuth } = flow.fields;
  const { found } = flow;

  return (
    <FormSheet
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : flow.close())}
      title={t('add', 'Add connector')}
      onSubmit={flow.submit}
      submitLabel={flow.submitLabel}
      submitting={flow.pending}
    >
      <div className="space-y-1.5">
        <Label htmlFor={ids.url}>{t('url', 'Server URL')}</Label>
        <Input
          id={ids.url}
          type="url"
          inputMode="url"
          placeholder="https://mcp.example.com/mcp"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
        />
      </div>
      {found && <Found probe={found} />}
      <div className="space-y-1.5">
        <Label htmlFor={ids.name}>{t('name', 'Name')}</Label>
        <Input
          id={ids.name}
          placeholder={found?.serverName ?? hostOf(url) ?? 'Linear'}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <ConnectionScopePicker
        open={manages ? ['personal', 'org'] : ['personal']}
        scope={scope}
        onChange={setScope}
      />
      {found && found.auth !== 'none' && (
        <AuthFields
          draft={auth}
          onChange={setAuth}
          keep={false}
          registers={Boolean(found.oauth?.dynamicRegistration)}
          callbackUrl={found.callbackUrl}
        />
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
  const [url, setUrl] = useState(server.url);
  const [name, setName] = useState(server.name);
  const [auth, setAuth] = useState<AuthDraft>(() => emptyAuth(server.auth, server.clientId ?? ''));
  const update = useUpdateConnector(onClose);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    const { clientId, ...credentials } = credentialsOf(auth);
    const newClient = clientId && clientId !== server.clientId;

    update.mutate({
      id: server.id,
      ...(name.trim() && name.trim() !== server.name ? { name: name.trim() } : {}),
      ...(url.trim() !== server.url ? { url: url.trim() } : {}),
      ...(auth.auth !== server.auth ? { auth: auth.auth } : {}),
      ...credentials,
      ...(newClient || (clientId && credentials.clientSecret) ? { clientId } : {}),
    });
  };

  return (
    <FormSheet
      open
      onOpenChange={(next) => !next && onClose()}
      title={t('edit', 'Edit connector')}
      onSubmit={submit}
      submitting={update.isPending}
    >
      <div className="space-y-1.5">
        <Label htmlFor={ids.name}>{t('name', 'Name')}</Label>
        <Input id={ids.name} value={name} onChange={(event) => setName(event.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={ids.url}>{t('url', 'Server URL')}</Label>
        <Input
          id={ids.url}
          type="url"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
        />
      </div>
      <AuthFields
        draft={auth}
        onChange={setAuth}
        keep={auth.auth === server.auth}
        registers={server.dynamicClient || !server.clientId}
        callbackUrl={null}
      />
    </FormSheet>
  );
};
