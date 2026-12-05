import type { IntegrationScope, VaultConnection } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconLogin2, IconPlugConnected } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, buttonVariants, cn, Spinner, useToast } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import type { Integration } from '~/modules/settings/integrations/catalog';
import {
  ConnectionFieldInputs,
  connectionKeys,
  type ConnectionValues,
  useConnectionsChanged,
} from '~/modules/settings/integrations/ConnectionFields';
import {
  IntegrationMark,
  useIntegrationText,
} from '~/modules/settings/integrations/IntegrationStatusBadge';
import { ConnectionNameInput, useConnectionName } from '~/modules/settings/vault/ConnectionName';
import {
  ConnectionScopePicker,
  useConnectionScope,
} from '~/modules/settings/vault/ConnectionScope';
import { connectsThroughApp } from '~/modules/settings/vault/GithubAppPicker';
import { useKeyedIntegrations } from '~/modules/settings/vault/useVault';
import {
  ConnectCard,
  ConnectedRow,
  type ConnectProps,
  Problem,
  useRememberSignIn,
  useReturnTo,
} from './connectCard';

type FormProps = ConnectProps & { integration: Integration; brand: string };

const useFailed = () => {
  const { toast } = useToast();

  return (error: unknown) => toast({ variant: 'destructive', title: messageOf(error) });
};

const SignIn = ({ card, integration, brand, scope: wanted }: FormProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const returnTo = useReturnTo();
  const rememberSignIn = useRememberSignIn();
  const onError = useFailed();
  const { open, scope, setScope } = useConnectionScope(integration, wanted);

  const authorize = useMutation(
    orpc.integrations.authorize.mutationOptions({
      onSuccess: ({ url }) => window.location.assign(url),
      onError,
    }),
  );

  return (
    <>
      <ConnectionScopePicker open={open} scope={scope} onChange={setScope} />
      {!integration.oauth?.client && (
        <Link
          to={paths.settings.integration(integration.key)}
          className="text-xs text-primary-text underline"
        >
          {t('set-up-app', 'Set up the app first')}
        </Link>
      )}
      <Button
        size="sm"
        className="self-end"
        disabled={!integration.oauth?.client || authorize.isPending}
        onClick={() => {
          rememberSignIn(card);
          authorize.mutate({ key: integration.key, scope, returnTo });
        }}
      >
        <IconLogin2 />
        {t('sign-in-with', 'Sign in with {{name}}', { name: brand })}
      </Button>
    </>
  );
};

const KeysForm = ({ integration, brand, scope: wanted, onDone }: FormProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const id = useId();
  const onError = useFailed();
  const changed = useConnectionsChanged();
  const { open, scope, setScope } = useConnectionScope(integration, wanted);
  const { name, setName, taken, ready: named } = useConnectionName(integration);
  const [values, setValues] = useState<ConnectionValues>({});
  const [done, setDone] = useState(false);
  const { keys, ready } = connectionKeys(integration, values);

  const connect = useMutation(
    orpc.integrations.connect.mutationOptions({
      onSuccess: (connection) => {
        setValues({});
        setDone(true);
        void changed();
        onDone({ kind: 'integration', id: connection.id, name: connection.name });
      },
      onError,
    }),
  );

  if (done) return <ConnectedRow />;

  if (scope === 'org' && connectsThroughApp(integration.key)) {
    return (
      <>
        <ConnectionScopePicker open={open} scope={scope} onChange={setScope} />
        <Link
          to={paths.settings.integration(integration.key)}
          className={cn(buttonVariants({ size: 'sm' }), 'self-end')}
        >
          <IconPlugConnected />
          {t('github-org', 'Connect in Settings')}
        </Link>
      </>
    );
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        connect.mutate({ key: integration.key, name: name.trim(), scope, keys });
      }}
    >
      <ConnectionScopePicker open={open} scope={scope} onChange={setScope} />
      <ConnectionNameInput
        id={`${id}-name`}
        integration={integration}
        name={name}
        taken={taken}
        onChange={setName}
      />
      <ConnectionFieldInputs
        integration={integration}
        values={values}
        onChange={(key, value) => setValues((current) => ({ ...current, [key]: value }))}
      />
      <Button
        type="submit"
        size="sm"
        className="self-end"
        disabled={!ready || !named || connect.isPending}
      >
        <IconPlugConnected />
        {t('connect-named', 'Connect {{name}}', { name: brand })}
      </Button>
    </form>
  );
};

const scopeOf = (connection: VaultConnection): IntegrationScope =>
  connection.ownerId === null ? 'org' : 'personal';

const connectedIn = (rows: VaultConnection[], key: string, scope: IntegrationScope) =>
  rows.some((row) => row.key === key && row.status === 'active' && scopeOf(row) === scope);

const IntegrationCard = (props: ConnectProps & { integration: Integration }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const { integration, live, returned, scope } = props;
  const brand = useIntegrationText()(integration).name;
  const [again, setAgain] = useState(false);
  const mark = <IntegrationMark integration={integration} />;
  const title = props.label ?? brand;

  const connections = useQuery(
    orpc.integrations.connections.queryOptions({
      input: { key: integration.key },
      enabled: Boolean(scope),
    }),
  );

  if (scope && connections.isError) {
    return (
      <ConnectCard title={title} mark={mark}>
        <Problem text={messageOf(connections.error)} onRetry={() => void connections.refetch()} />
      </ConnectCard>
    );
  }

  if (scope && connections.isPending) return <Spinner />;

  const connected = scope
    ? connectedIn(connections.data?.data ?? [], integration.key, scope)
    : integration.status.state === 'connected';

  if (returned.done || (connected && !again)) {
    return (
      <ConnectCard title={title} mark={mark}>
        <ConnectedRow onAgain={live && !returned.done ? () => setAgain(true) : undefined} />
      </ConnectCard>
    );
  }

  const Form = integration.oauth ? SignIn : KeysForm;

  return (
    <ConnectCard title={title} mark={mark}>
      <Problem text={returned.error} onRetry={returned.retry} />
      {live ? (
        <Form {...props} brand={brand} />
      ) : (
        <p className="text-xs text-muted-foreground">{t('not-connected', 'Not connected')}</p>
      )}
    </ConnectCard>
  );
};

export const ConnectIntegration = (props: ConnectProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const { integrations, listed } = useKeyedIntegrations({ integration: props.target });
  const title = props.label ?? props.target ?? t('app', 'App');

  const integration = props.target
    ? integrations.find((item) => item.key === props.target)
    : undefined;

  if (listed.isError) {
    return (
      <ConnectCard title={title}>
        <Problem text={messageOf(listed.error)} onRetry={() => void listed.refetch()} />
      </ConnectCard>
    );
  }

  if (listed.isPending) return <Spinner />;

  if (!integration) {
    return (
      <ConnectCard title={title}>
        <Problem text={t('unknown', 'Not available here')} />
      </ConnectCard>
    );
  }

  return <IntegrationCard key={integration.key} {...props} integration={integration} />;
};
