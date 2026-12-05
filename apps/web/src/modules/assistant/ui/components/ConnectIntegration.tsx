import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconLogin2, IconPlugConnected } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Spinner, useToast } from 'erxes-ui';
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
import { useKeyedIntegrations } from '~/modules/settings/vault/useVault';
import { ConnectCard, ConnectedRow, type ConnectProps, Problem, useReturnTo } from './connectCard';

type FormProps = ConnectProps & { integration: Integration; brand: string };

const useFailed = () => {
  const { toast } = useToast();

  return (error: unknown) => toast({ variant: 'destructive', title: messageOf(error) });
};

const SignIn = ({ integration, brand, scope: wanted }: FormProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const returnTo = useReturnTo();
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
        onClick={() => authorize.mutate({ key: integration.key, scope, returnTo })}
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

const IntegrationCard = (props: ConnectProps & { integration: Integration }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const { integration, live, returned } = props;
  const brand = useIntegrationText()(integration).name;
  const [again, setAgain] = useState(false);
  const connected = integration.status.state === 'connected';
  const mark = <IntegrationMark integration={integration} />;

  if (returned.done || (connected && !again)) {
    return (
      <ConnectCard title={props.label ?? brand} mark={mark}>
        <ConnectedRow onAgain={live && !returned.done ? () => setAgain(true) : undefined} />
      </ConnectCard>
    );
  }

  const Form = integration.oauth ? SignIn : KeysForm;

  return (
    <ConnectCard title={props.label ?? brand} mark={mark}>
      <Problem text={returned.error} />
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
  const { integrations, loading } = useKeyedIntegrations({ integration: props.target });

  const integration = props.target
    ? integrations.find((item) => item.key === props.target)
    : undefined;

  if (loading) return <Spinner />;

  if (!integration) {
    return (
      <ConnectCard title={props.label ?? props.target ?? t('app', 'App')}>
        <Problem text={t('unknown', 'Not available here')} />
      </ConnectCard>
    );
  }

  return <IntegrationCard key={integration.key} {...props} integration={integration} />;
};
